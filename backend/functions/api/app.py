"""Andaaz Se API (behind API Gateway; every route except /config and /i18n needs a Cognito sign-in).

Routes:
  POST /ideas/save             -> keep an "Ask a recipe" answer in My recipes (marked as an AI recipe)
  POST /jobs/{id}/photo        -> photos of a handwritten recipe become a recipe card
  POST /ideas                  -> "Ask for a recipe": an AI recipe for any dish, shown once, never saved
  GET  /config                 -> public: Cognito details the website needs to sign people in
  GET  /i18n/{lang}            -> public: website text in one of the 11 languages (translated once, then cached)
  POST /jobs                   -> presigned S3 upload URLs for the audio and photos
  POST /jobs/{id}/start        -> saves the details, starts Amazon Transcribe in dadi's language
  GET  /jobs/{id}?lang=xx      -> status, and the recipe (in language xx if translated) once ready
  POST /jobs/{id}/translate    -> asks the agent to translate a finished recipe into another language
  POST /jobs/{id}/share        -> owner adds / removes the recipe from the community cookbook
  POST /jobs/{id}/delete       -> owner removes the recipe from their list and the cookbook
  GET  /me/recipes             -> the signed-in person's recipes
  GET  /community              -> recipes people chose to share
  POST /jobs/{id}/edit         -> owner fixes the recipe text by hand
  GET  /me/favs                -> my favourite recipes (mine, community or friends')
  POST /favs                   -> {id, on}: add or remove a favourite
  POST /jobs/{id}/retry        -> owner: write the recipe again from the same recording (after a failure)
  POST /jobs/{id}/rewrite      -> owner fixes what dadi said (the transcript) and the agent writes it again
  POST /jobs/{id}/cover        -> owner adds a photo of the finished dish
  GET  /jobs/{id}/reviews      -> star ratings and reviews
  POST /jobs/{id}/review       -> rate and review someone else's recipe (1-5 stars)
  GET  /friends                -> friends, and friend requests sent and received
  POST /friends/request        -> send a friend request by email
  POST /friends/respond        -> accept or decline a request
  POST /friends/remove         -> unfriend, or cancel a request
  GET  /friends/{sub}/recipes  -> all of a friend's recipes (private ones too)
"""
import json
import os
import re
import time
import urllib.parse
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import boto3
from botocore.config import Config

import kitchen_words
from botocore.exceptions import ClientError

BUCKET = os.environ["BUCKET"]
REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
FALLBACK_LANGS = [l.strip() for l in os.environ.get("LANGUAGE_OPTIONS", "hi-IN,en-IN").split(",") if l.strip()]
AGENT_FUNCTION = os.environ.get("AGENT_FUNCTION", "")
USER_POOL_CLIENT_ID = os.environ.get("USER_POOL_CLIENT_ID", "")
USER_POOL_ID = os.environ.get("USER_POOL_ID", "")

# Regional endpoint + SigV4: browsers can't follow S3's 307 redirect from the global endpoint.
s3 = boto3.client(
    "s3",
    region_name=REGION,
    endpoint_url=f"https://s3.{REGION}.amazonaws.com",
    config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
)
transcribe = boto3.client("transcribe")
lambda_client = boto3.client("lambda")
# The chat waits for the AI's answer, so it needs a client that gives up before API Gateway's 30 s limit.
chat_client = boto3.client("lambda", config=Config(read_timeout=26, connect_timeout=3, retries={"max_attempts": 0}))
cognito = boto3.client("cognito-idp")

# The 11 Indian languages Amazon Transcribe supports: website code -> Transcribe code.
LANGS = {
    "en": "en-IN", "hi": "hi-IN", "bn": "bn-IN", "gu": "gu-IN", "kn": "kn-IN", "ml": "ml-IN",
    "mr": "mr-IN", "or": "or-IN", "pa": "pa-IN", "ta": "ta-IN", "te": "te-IN",
}
UI_STATIC = {"en", "hi", "te", "ta"}  # website text for these ships with the site
UI_VERSION = "v13"

AUDIO_FORMATS = {"webm": "webm", "mp4": "mp4", "m4a": "mp4", "mp3": "mp3", "wav": "wav",
                 "ogg": "ogg", "flac": "flac", "amr": "amr"}
JOB_ID_RE = re.compile(r"^[a-f0-9]{32}$")
FESTIVALS = ("sankranti", "pongal", "lohri", "holi", "ugadi", "eid", "raksha_bandhan", "janmashtami", "ganesh_chaturthi",
             "onam", "navratri", "durga_puja", "diwali", "christmas", "birthday", "wedding")
YT_RE = re.compile(r"^https?://(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|live/)|youtu\.be/)([\w-]{6,20})")
SUB_RE = re.compile(r"^[0-9a-f-]{36}$")
EMAIL_RE = re.compile(r"^[^@\s\"\\]+@[^@\s\"\\]+\.[^@\s\"\\]+$")


# ---------------------------------------------------------------- helpers
def _resp(status, body):
    return {"statusCode": status, "headers": {"content-type": "application/json"},
            "body": json.dumps(body, ensure_ascii=False)}


def _body(event):
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        import base64
        raw = base64.b64decode(raw).decode()
    return json.loads(raw)


def _user(event):
    claims = (((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt") or {}).get("claims") or {}
    email = (claims.get("email") or "").lower()
    return {"sub": claims.get("sub"), "email": email, "name": claims.get("name") or email.split("@")[0]}


def _get_json(key):
    try:
        return json.loads(s3.get_object(Bucket=BUCKET, Key=key)["Body"].read())
    except ClientError as e:
        if e.response["Error"]["Code"] in ("NoSuchKey", "404"):
            return None
        raise


def _put_json(key, data):
    s3.put_object(Bucket=BUCKET, Key=key, Body=json.dumps(data, ensure_ascii=False).encode(),
                  ContentType="application/json")


def _delete(key):
    try:
        s3.delete_object(Bucket=BUCKET, Key=key)
    except ClientError:
        pass


def _presign_get(key, expires=3600):
    return s3.generate_presigned_url("get_object", Params={"Bucket": BUCKET, "Key": key}, ExpiresIn=expires)


def _invoke_agent(payload):
    lambda_client.invoke(FunctionName=AGENT_FUNCTION, InvocationType="Event", Payload=json.dumps(payload).encode())


def _can_view(meta, user):
    owner = meta.get("owner")
    if owner is None or owner == user["sub"] or meta.get("shared"):  # recipes from before sign-in have no owner
        return True
    if meta.get("deleted") or owner not in _friends(user["sub"])["friends"]:
        return False
    # friends see private recipes too; "close" ones only if the owner marked you as a close friend
    return meta.get("audience") != "close" or _is_close(owner, user["sub"])


def _is_close(owner, viewer):
    return bool(_friends(owner)["friends"].get(viewer, {}).get("close"))


def _card(job_id, meta):
    """A small summary of a recipe for the My recipes / Community lists."""
    recipe = _get_json(f"recipes/{job_id}.json")
    if recipe is not None:
        status = "ready"
    elif _get_json(f"recipes/{job_id}.error.json") is not None:
        status = "failed"
    else:
        status = "cooking"
        since = meta.get("retriedAt") or meta.get("createdAt")
        try:  # nothing after 25 minutes means it got stuck (older recipes from before the time-limit guard)
            if since and (datetime.now(timezone.utc) - datetime.fromisoformat(since)).total_seconds() > 1500:
                status = "failed"
        except ValueError:
            pass
    card = {"id": job_id, "status": status, "cook": meta.get("cook", "Dadi"), "title": meta.get("title") or "",
            "lang": meta.get("lang", "en"), "speaks": meta.get("speaks"), "shared": bool(meta.get("shared")),
            "ownerName": meta.get("ownerName", ""), "createdAt": meta.get("createdAt"),
            "place": meta.get("place", ""), "isOwner": False,
            "audience": "close" if meta.get("audience") == "close" else "friends", "source": meta.get("source", "voice")}
    if meta.get("cover"):
        card["coverUrl"] = _presign_get(meta["cover"])
    fest = meta.get("festivals") if "festivals" in meta else (recipe or {}).get("festivals", [])
    card["festivals"] = [f for f in (fest or []) if f in FESTIVALS]
    if recipe:
        card.update(title=recipe.get("title", card["title"]), title_native=recipe.get("title_native", ""),
                    steps=len(recipe.get("steps", [])), time=recipe.get("total_time", ""),
                    category=recipe.get("category", "other"), story=(recipe.get("story") or "")[:160],
                    dish_en=recipe.get("dish_en", ""))
    rating = _get_json(f"ratings/{job_id}.json")
    if rating:
        card.update(rating=rating.get("avg", 0), ratingCount=rating.get("count", 0))
    return card


def _list(prefix, limit=60):
    keys = []
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=prefix):
        keys += [(o["LastModified"], o["Key"]) for o in page.get("Contents", [])]
    keys.sort(reverse=True)

    def one(key):
        job_id = key.rsplit("/", 1)[-1].removesuffix(".json")
        meta = _get_json(f"uploads/{job_id}/meta.json")
        return _card(job_id, meta) if meta and not meta.get("deleted") else None

    with ThreadPoolExecutor(max_workers=16) as pool:
        return [c for c in pool.map(one, [k for _, k in keys[:limit]]) if c]



# ---------------------------------------------------------------- custom vocabularies
# Amazon Transcribe hears "thoda sa", "chutki", "tadka", "jeera" far better when it is told these words exist.
# One custom vocabulary per language (word lists in kitchen_words.py). They are created by the app itself the first
# time the website loads (it takes Transcribe a few minutes to get one READY), then used on every recording.
# If Transcribe rejects a full list (an unsupported character), a smaller "lite" list of single words is tried instead.
VOCAB_VERSION = "v1"
_vocab = {"checked": False, "ready": {}, "at": 0.0}


def _vocab_name(code, lite=False):
    return f"andaaz-kitchen-{VOCAB_VERSION}{'-lite' if lite else ''}-{code}"


def _list_vocabs(**extra):
    out, token = [], None
    while True:
        kw = dict(NameContains=f"andaaz-kitchen-{VOCAB_VERSION}", MaxResults=100, **extra)
        if token:
            kw["NextToken"] = token
        r = transcribe.list_vocabularies(**kw)
        out += r.get("Vocabularies", [])
        token = r.get("NextToken")
        if not token:
            return out


def _create_vocab(code, lite):
    name, words = _vocab_name(code, lite), kitchen_words.phrases(code)
    if lite:
        rows = ["Phrase"] + [w for w in words if "-" not in w][:80]
    else:  # table format: multi-word phrases use hyphens; DisplayAs writes them back with spaces
        rows = ["Phrase\tDisplayAs"] + [f"{w}\t{w.replace('-', ' ') if '-' in w else ''}" for w in words]
    key = f"vocab/{name}.txt"
    s3.put_object(Bucket=BUCKET, Key=key, Body=("\n".join(rows) + "\n").encode("utf-8"), ContentType="text/plain")
    try:
        transcribe.create_vocabulary(VocabularyName=name, LanguageCode=code, VocabularyFileUri=f"s3://{BUCKET}/{key}")
        print(f"Created custom vocabulary {name} ({len(rows) - 1} words)")
    except ClientError as e:
        print(f"Transcribe did not take the {code} vocabulary: {e}")


def ensure_vocabularies():
    """Create any missing kitchen vocabularies. Runs once per Lambda container and never breaks a request."""
    if _vocab["checked"]:
        return
    _vocab["checked"] = True
    try:
        have = {v["VocabularyName"]: v for v in _list_vocabs()}
        for code in kitchen_words.VOCAB:
            full, lite = have.get(_vocab_name(code)), have.get(_vocab_name(code, True))
            if not full:
                _create_vocab(code, lite=False)
            elif full.get("VocabularyState") == "FAILED" and not lite:
                print(f"{_vocab_name(code)} failed ({full.get('FailureReason', '')}); trying the lite list")
                _create_vocab(code, lite=True)
    except Exception as e:  # missing permission, throttling...: recordings still work, just without the word lists
        print(f"Custom vocabulary setup skipped: {e}")


def ready_vocabs():
    """{language code: vocabulary name} for the vocabularies Transcribe can use right now (cached 5 minutes)."""
    if time.time() - _vocab["at"] < 300:
        return _vocab["ready"]
    ready = {}
    try:
        for v in _list_vocabs(StateEquals="READY"):
            name, code = v["VocabularyName"], v["LanguageCode"]
            if code not in ready or "-lite-" in ready[code]:  # the full list beats the lite one
                ready[code] = name
    except Exception as e:
        print(f"Could not list custom vocabularies: {e}")
    _vocab.update(ready=ready, at=time.time())
    return ready


def with_vocab(extra, ready):
    """The same Transcribe settings, plus the kitchen vocabulary for each language that has one."""
    if "LanguageCode" in extra and extra["LanguageCode"] in ready:
        return {**extra, "Settings": {"VocabularyName": ready[extra["LanguageCode"]]}}
    if extra.get("LanguageOptions"):
        ids = {c: {"VocabularyName": ready[c]} for c in extra["LanguageOptions"] if c in ready}
        if ids:
            return {**extra, "LanguageIdSettings": ids}
    return extra


# ---------------------------------------------------------------- routes
def _family_words(body):
    """Up to 30 of the family's own words (dish names, nicknames for things) the user typed, comma-separated."""
    raw = re.split(r"[,\n;]+", str(body.get("words") or "")[:400])
    return [w.strip()[:40] for w in raw if w.strip()][:30]


def public_config():
    ensure_vocabularies()
    return _resp(200, {"region": REGION, "userPoolClientId": USER_POOL_CLIENT_ID,
                       "languages": list(LANGS)})


def ui_text(lang):
    if lang not in LANGS or lang in UI_STATIC:
        return _resp(404, {"error": "No such language"})
    key = f"i18n/{UI_VERSION}/{lang}.json"
    text = _get_json(key)
    if text is not None:
        return _resp(200, {"status": "ready", "text": text})
    marker = f"i18n/{UI_VERSION}/{lang}.pending"
    try:
        age = time.time() - s3.head_object(Bucket=BUCKET, Key=marker)["LastModified"].timestamp()
    except ClientError:
        age = None
    if age is None or age > 300:  # nobody is translating it right now
        s3.put_object(Bucket=BUCKET, Key=marker, Body=b"1")
        _invoke_agent({"action": "ui", "lang": lang, "key": key})
    return _resp(202, {"status": "translating"})


def create_job(event):
    body = _body(event)
    ext = (body.get("audioExt") or "webm").lower().strip(".")
    if ext not in AUDIO_FORMATS:
        return _resp(400, {"error": f"Unsupported audio type .{ext}. Use one of {sorted(AUDIO_FORMATS)}"})
    photo_count = max(0, min(int(body.get("photoCount", 0)), 20))

    job_id = uuid.uuid4().hex
    audio_key = f"uploads/{job_id}/audio.{ext}"
    photos = []
    for i in range(photo_count):
        key = f"uploads/{job_id}/photo-{i}.jpg"
        photos.append({"key": key, "url": s3.generate_presigned_url(
            "put_object", Params={"Bucket": BUCKET, "Key": key}, ExpiresIn=900)})

    frame_count = max(0, min(int(body.get("frameCount", 0) or 0), 60))
    frames = [{"key": f"uploads/{job_id}/frame-{i}.jpg", "url": s3.generate_presigned_url(
        "put_object", Params={"Bucket": BUCKET, "Key": f"uploads/{job_id}/frame-{i}.jpg"}, ExpiresIn=900)}
        for i in range(frame_count)]

    page_count = max(0, min(int(body.get("pageCount", 0) or 0), 6))
    pages = [{"key": f"uploads/{job_id}/page-{i}.jpg", "url": s3.generate_presigned_url(
        "put_object", Params={"Bucket": BUCKET, "Key": f"uploads/{job_id}/page-{i}.jpg"}, ExpiresIn=900)}
        for i in range(page_count)]

    cover = None
    if body.get("cover"):
        key = f"uploads/{job_id}/cover-{uuid.uuid4().hex[:8]}.jpg"
        cover = {"key": key, "url": s3.generate_presigned_url(
            "put_object", Params={"Bucket": BUCKET, "Key": key}, ExpiresIn=900)}

    return _resp(200, {
        "jobId": job_id,
        "audioKey": audio_key,
        "coverUpload": cover,
        "frameUploads": frames,
        "pageUploads": pages,
        "audioUploadUrl": s3.generate_presigned_url(
            "put_object", Params={"Bucket": BUCKET, "Key": audio_key}, ExpiresIn=900),
        "photoUploads": photos,
    })


def start_job(event, job_id, user):
    body = _body(event)
    ext = (body.get("audioExt") or "webm").lower().strip(".")
    audio_key = f"uploads/{job_id}/audio.{ext}"
    speaks = body.get("speaks") if body.get("speaks") in LANGS else None

    meta = {
        "jobId": job_id,
        "owner": user["sub"],
        "ownerName": (body.get("ownerName") or user["name"] or "")[:60],
        "title": (body.get("title") or "")[:120],
        "cook": (body.get("cook") or "Dadi")[:60],
        "lang": body.get("lang") if body.get("lang") in LANGS else "en",
        "speaks": speaks,
        "shared": bool(body.get("shared")),
        "audience": "close" if body.get("audience") == "close" else "friends",
        "place": (body.get("place") or "")[:60],
        "words": _family_words(body),
        "audioKey": audio_key,
        "moments": [
            {"t": float(m.get("t", 0)), "note": str(m.get("note", ""))[:200], "photoKey": m.get("photoKey")}
            for m in (body.get("moments") or [])[:50]
        ],
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    if body.get("video"):  # a video recording: pictures of her hands, a few seconds apart
        meta["source"] = "video"
        meta["frames"] = [{"t": float(f.get("t", 0)), "key": f["key"]} for f in (body.get("frames") or [])[:60]
                          if isinstance(f, dict) and re.fullmatch(rf"uploads/{job_id}/frame-\d+\.jpg", str(f.get("key", "")))]
    cover = body.get("coverKey") or ""
    if cover.startswith(f"uploads/{job_id}/cover-") and cover.endswith(".jpg"):
        meta["cover"] = cover
    _put_json(f"uploads/{job_id}/meta.json", meta)
    _put_json(f"index/users/{user['sub']}/{job_id}.json", {"id": job_id})
    if meta["shared"]:
        _put_json(f"index/community/{job_id}.json", {"id": job_id})

    base = dict(
        TranscriptionJobName=f"andaaz-{job_id}",
        Media={"MediaFileUri": f"s3://{BUCKET}/{audio_key}"},
        MediaFormat=AUDIO_FORMATS[ext],
        OutputBucketName=BUCKET,
        OutputKey=f"transcripts/{job_id}.json",
    )
    if speaks == "en":
        attempts = [dict(LanguageCode="en-IN")]
    elif speaks:
        # Dadi's own language, plus English for the words everyone mixes in ("gas", "cooker", "mixie").
        # If Transcribe can't mix this language with English, listen for her language alone.
        attempts = [dict(IdentifyMultipleLanguages=True, LanguageOptions=[LANGS[speaks], "en-IN"]),
                    dict(LanguageCode=LANGS[speaks])]
    elif len(FALLBACK_LANGS) > 1:
        attempts = [dict(IdentifyMultipleLanguages=True, LanguageOptions=FALLBACK_LANGS)]
    else:
        attempts = [dict(LanguageCode=FALLBACK_LANGS[0])]
    # Each option first with the kitchen vocabulary, then (if Transcribe refuses that) without it.
    ensure_vocabularies()
    ready = ready_vocabs()
    tries = []
    for a in attempts:
        v = with_vocab(a, ready)
        tries += [v, a] if v is not a else [a]
    attempts = tries
    for i, extra in enumerate(attempts):
        try:
            transcribe.start_transcription_job(**base, **extra)
            if extra.get("Settings") or extra.get("LanguageIdSettings"):
                print(f"Transcribing {job_id} with the kitchen vocabulary")
            break
        except ClientError as e:
            if e.response["Error"]["Code"] != "BadRequestException" or i == len(attempts) - 1:
                raise
            print(f"Transcribe refused {extra}, trying the next option: {e}")
    return _resp(200, {"jobId": job_id, "status": "transcribing"})


def get_job(job_id, user, lang=None):
    meta = _get_json(f"uploads/{job_id}/meta.json")
    if meta is None or not _can_view(meta, user):
        return _resp(404, {"error": "No such recipe"})
    meta["isOwner"] = meta.get("owner") == user["sub"]

    media = {"audioUrl": _presign_get(meta["audioKey"]) if meta.get("audioKey") else None,
             "photoUrls": {m["photoKey"]: _presign_get(m["photoKey"])
                           for m in meta.get("moments", []) if m.get("photoKey")}}
    if meta.get("cover"):
        media["coverUrl"] = _presign_get(meta["cover"])
    public_meta = {k: v for k, v in meta.items() if k != "owner"}

    recipe = _get_json(f"recipes/{job_id}.json")
    if recipe is not None:
        recipe.setdefault("lang", meta.get("lang", "en"))
        if "festivals" in meta:
            recipe["festivals"] = meta["festivals"]
        out = {"status": "ready", "recipe": recipe, "meta": public_meta, **media}
        if lang in LANGS and lang != recipe["lang"]:
            translated = _get_json(f"recipes/{job_id}.{lang}.json")
            if translated is not None:
                if "festivals" in meta:
                    translated["festivals"] = meta["festivals"]
                out["recipe"] = translated
            elif _get_json(f"recipes/{job_id}.{lang}.error.json") is not None:
                out["translation"] = "failed"
            else:
                out["translation"] = "missing"
        return _resp(200, out)

    err = _get_json(f"recipes/{job_id}.error.json")
    if err is not None:
        return _resp(200, {"status": "failed", "error": err.get("error", "The agent could not finish"),
                           "canRetry": meta.get("owner") == user["sub"]})
    if _get_json(f"uploads/{job_id}/transcript-edit.json") is not None:
        return _resp(200, {"status": "cooking"})  # rewriting from the fixed transcript
    if meta.get("source") in ("text", "youtube", "photo"):  # a written recipe or a YouTube video: no listening step, the AI is writing it
        return _resp(200, {"status": "cooking", "stuck": _older_than(meta.get("retriedAt") or meta.get("createdAt"), 720),
                           "canRetry": meta.get("owner") == user["sub"]})

    try:
        tj = transcribe.get_transcription_job(TranscriptionJobName=f"andaaz-{job_id}")["TranscriptionJob"]
        state = tj["TranscriptionJobStatus"]
    except ClientError:
        state = "UNKNOWN"
    if state == "FAILED":
        return _resp(200, {"status": "failed", "error": tj.get("FailureReason", "Transcription failed")})
    if state == "COMPLETED":
        # transcript done, the agent is writing the recipe; after 12 minutes it is surely stuck
        since = meta.get("retriedAt") or (tj.get("CompletionTime").isoformat() if tj.get("CompletionTime") else None)
        stuck = False
        if since:
            try:
                stuck = (datetime.now(timezone.utc) - datetime.fromisoformat(since)).total_seconds() > 720
            except (TypeError, ValueError):
                stuck = False
        return _resp(200, {"status": "cooking", "stuck": stuck, "canRetry": meta.get("owner") == user["sub"]})
    return _resp(200, {"status": "transcribing"})


def _older_than(since, seconds):
    try:
        return bool(since) and (datetime.now(timezone.utc) - datetime.fromisoformat(since)).total_seconds() > seconds
    except (TypeError, ValueError):
        return False


def festivals_job(event, job_id, user):
    meta = _owned(job_id, user)
    if meta is None:
        return _resp(404, {"error": "No such recipe"})
    meta["festivals"] = [f for f in dict.fromkeys(_body(event).get("festivals") or []) if f in FESTIVALS][:6]
    _put_json(f"uploads/{job_id}/meta.json", meta)
    return _resp(200, {"festivals": meta["festivals"]})


def text_job(event, job_id, user):
    """A recipe that is already written down (a notebook, a WhatsApp message): the AI tidies and translates it."""
    body = _body(event)
    text = str(body.get("text") or "").strip()
    if len(text) < 20:
        return _resp(400, {"error": "too_short"})
    if _get_json(f"uploads/{job_id}/meta.json") is not None:
        return _resp(409, {"error": "Already started"})
    meta = _new_meta(body, job_id, user, "text")
    _put_json(f"uploads/{job_id}/text.json", {"text": text[:12000]})
    _save_new(meta)
    _invoke_agent({"action": "text", "jobId": job_id})
    return _resp(202, {"jobId": job_id, "status": "cooking"})


def youtube_job(event, job_id, user):
    """A public YouTube cooking video: Gemini watches it and the agent writes the recipe with real measures."""
    body = _body(event)
    m = YT_RE.match(str(body.get("url") or "").strip())
    if not m:
        return _resp(400, {"error": "bad_url"})
    if _get_json(f"uploads/{job_id}/meta.json") is not None:
        return _resp(409, {"error": "Already started"})
    meta = _new_meta(body, job_id, user, "youtube")
    meta["youtube"] = f"https://www.youtube.com/watch?v={m.group(1)}"
    _save_new(meta)
    _invoke_agent({"action": "youtube", "jobId": job_id})
    return _resp(202, {"jobId": job_id, "status": "cooking"})


def _save_new(meta):
    job_id = meta["jobId"]
    _put_json(f"uploads/{job_id}/meta.json", meta)
    _put_json(f"index/users/{meta['owner']}/{job_id}.json", {"id": job_id})
    if meta["shared"]:
        _put_json(f"index/community/{job_id}.json", {"id": job_id})


def _new_meta(body, job_id, user, source):
    meta = {
        "jobId": job_id, "owner": user["sub"], "source": source,
        "ownerName": (body.get("ownerName") or user["name"] or "")[:60],
        "title": (body.get("title") or "")[:120],
        "cook": (body.get("cook") or "Dadi")[:60],
        "lang": body.get("lang") if body.get("lang") in LANGS else "en",
        "shared": bool(body.get("shared")),
        "audience": "close" if body.get("audience") == "close" else "friends",
        "place": (body.get("place") or "")[:60],
        "words": _family_words(body),
        "moments": [],
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    cover = body.get("coverKey") or ""
    if cover.startswith(f"uploads/{job_id}/cover-") and cover.endswith(".jpg"):
        meta["cover"] = cover
    return meta


def translate_job(event, job_id, user):
    lang = _body(event).get("lang")
    if lang not in LANGS:
        return _resp(400, {"error": "Unsupported language"})
    meta = _get_json(f"uploads/{job_id}/meta.json")
    if meta is None or not _can_view(meta, user):
        return _resp(404, {"error": "No such recipe"})
    if _get_json(f"recipes/{job_id}.json") is None:
        return _resp(409, {"error": "The recipe isn't ready yet"})
    if _get_json(f"recipes/{job_id}.{lang}.json") is not None:
        return _resp(200, {"status": "ready"})
    _delete(f"recipes/{job_id}.{lang}.error.json")  # clear an old failure so it can try again
    _invoke_agent({"action": "translate", "jobId": job_id, "lang": lang})
    return _resp(202, {"status": "translating"})


def _owned(job_id, user):
    meta = _get_json(f"uploads/{job_id}/meta.json")
    if meta is None or meta.get("owner") != user["sub"]:
        return None
    return meta


def share_job(event, job_id, user):
    meta = _owned(job_id, user)
    if meta is None:
        return _resp(404, {"error": "No such recipe"})
    body = _body(event)
    if "shared" in body:
        meta["shared"] = bool(body.get("shared"))
    if "audience" in body:
        meta["audience"] = "close" if body.get("audience") == "close" else "friends"
    meta["shared"] = bool(meta.get("shared"))
    _put_json(f"uploads/{job_id}/meta.json", meta)
    if meta["shared"]:
        _put_json(f"index/community/{job_id}.json", {"id": job_id})
    else:
        _delete(f"index/community/{job_id}.json")
    return _resp(200, {"shared": meta["shared"], "audience": meta.get("audience", "friends")})


def delete_job(job_id, user):
    meta = _owned(job_id, user)
    if meta is None:
        return _resp(404, {"error": "No such recipe"})
    _delete(f"index/users/{user['sub']}/{job_id}.json")
    _delete(f"index/community/{job_id}.json")
    meta["shared"] = False
    meta["deleted"] = True
    _put_json(f"uploads/{job_id}/meta.json", meta)
    return _resp(200, {"deleted": True})


# ---------------------------------------------------------------- fixing a recipe by hand
def _s(v, n):
    return str(v if v is not None else "")[:n]


def _clean_recipe(r, orig):
    """Keep only the fields the website shows, with sane lengths."""
    if not isinstance(r, dict) or not isinstance(r.get("ingredients"), list) or not isinstance(r.get("steps"), list):
        raise ValueError("Bad recipe")
    out = dict(orig)
    for k, n in (("title", 160), ("title_native", 160), ("story", 2000), ("serves", 80), ("total_time", 80)):
        if k in r:
            out[k] = _s(r[k], n)
    old_ing = orig.get("ingredients", [])
    out["ingredients"] = []
    for i, g in enumerate(r["ingredients"][:80]):
        base = old_ing[i] if i < len(old_ing) and isinstance(old_ing[i], dict) else {"andaaz": "", "confidence": "said", "note": ""}
        name = _s(g.get("name"), 160).strip()
        if name:
            out["ingredients"].append({**base, "name": name, "measure": _s(g.get("measure"), 80), "note": _s(g.get("note", base.get("note", "")), 300)})
    old_steps = orig.get("steps", [])
    out["steps"] = []
    for i, st in enumerate(r["steps"][:60]):
        base = old_steps[i] if i < len(old_steps) and isinstance(old_steps[i], dict) else {"dadi_quote": "", "cues": [], "start_seconds": 0, "moment_index": None}
        text = _s(st.get("instruction"), 2000).strip()
        if text:
            out["steps"].append({**base, "title": _s(st.get("title"), 160), "instruction": text, "duration": _s(st.get("duration", base.get("duration", "")), 80)})
    for k in ("dadi_tips", "ask_dadi", "allergens", "healthier"):
        if isinstance(r.get(k), list):
            out[k] = [_s(x, 400) for x in r[k][:30] if str(x).strip()]
    if not out["ingredients"] or not out["steps"]:
        raise ValueError("A recipe needs at least one ingredient and one step")
    out["edited"] = True
    return out


def _drop_translations(job_id):
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=f"recipes/{job_id}."):
        for o in page.get("Contents", []):
            _delete(o["Key"])


def edit_job(event, job_id, user):
    meta = _owned(job_id, user)
    orig = _get_json(f"recipes/{job_id}.json") if meta else None
    if orig is None:
        return _resp(404, {"error": "No such recipe"})
    body = _body(event)
    orig_lang = orig.get("lang", meta.get("lang", "en"))
    lang = body.get("lang") if body.get("lang") in LANGS else orig_lang
    if lang == orig_lang:
        new = _clean_recipe(body.get("recipe"), orig)
        _put_json(f"recipes/{job_id}.json", new)
        _drop_translations(job_id)  # the other languages are now out of date
    else:
        current = _get_json(f"recipes/{job_id}.{lang}.json") or orig
        new = _clean_recipe(body.get("recipe"), current)
        new["lang"] = lang
        _put_json(f"recipes/{job_id}.{lang}.json", new)
    return _resp(200, {"recipe": new})


def rewrite_job(event, job_id, user):
    meta = _owned(job_id, user)
    if meta is None:
        return _resp(404, {"error": "No such recipe"})
    raw = _body(event).get("transcript")
    lines = raw.split("\n") if isinstance(raw, str) else [str(x) for x in (raw or [])]
    lines = [l.strip()[:1000] for l in lines if l.strip()][:2000]
    if not lines:
        return _resp(400, {"error": "The transcript is empty"})
    _put_json(f"uploads/{job_id}/transcript-edit.json", {"lines": lines})
    _delete(f"recipes/{job_id}.json")
    _delete(f"recipes/{job_id}.error.json")
    _drop_translations(job_id)
    _invoke_agent({"action": "rewrite", "jobId": job_id})
    return _resp(202, {"status": "cooking"})


def retry_job(job_id, user):
    meta = _owned(job_id, user)
    if meta is None:
        return _resp(404, {"error": "No such recipe"})
    if _get_json(f"recipes/{job_id}.json") is not None:
        return _resp(200, {"status": "ready"})
    if meta.get("source") not in ("text", "youtube", "photo") and _get_json(f"transcripts/{job_id}.json") is None:
        return _resp(409, {"error": "She is still being listened to. Wait a little."})
    _delete(f"recipes/{job_id}.error.json")
    meta["retriedAt"] = datetime.now(timezone.utc).isoformat()
    _put_json(f"uploads/{job_id}/meta.json", meta)
    _invoke_agent({"action": "retry", "jobId": job_id})
    return _resp(202, {"status": "cooking"})


def cover_job(job_id, user):
    meta = _owned(job_id, user)
    if meta is None:
        return _resp(404, {"error": "No such recipe"})
    key = f"uploads/{job_id}/cover-{uuid.uuid4().hex[:8]}.jpg"
    old = meta.get("cover")
    meta["cover"] = key
    _put_json(f"uploads/{job_id}/meta.json", meta)
    if old:
        _delete(old)
    return _resp(200, {"key": key, "url": s3.generate_presigned_url(
        "put_object", Params={"Bucket": BUCKET, "Key": key}, ExpiresIn=900)})


# ---------------------------------------------------------------- ratings and reviews
def _reviews(job_id):
    out = []
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=f"reviews/{job_id}/"):
        for o in page.get("Contents", []):
            r = _get_json(o["Key"])
            if r:
                out.append(r)
    out.sort(key=lambda r: r.get("at", ""), reverse=True)
    return out


def _summary(reviews):
    n = len(reviews)
    return {"avg": round(sum(r["stars"] for r in reviews) / n, 1) if n else 0, "count": n}


def get_reviews(job_id, user):
    meta = _get_json(f"uploads/{job_id}/meta.json")
    if meta is None or not _can_view(meta, user):
        return _resp(404, {"error": "No such recipe"})
    reviews = _reviews(job_id)
    mine = next((r for r in reviews if r.get("sub") == user["sub"]), None)
    public = [{k: v for k, v in r.items() if k != "sub"} | {"mine": r.get("sub") == user["sub"]} for r in reviews]
    return _resp(200, {"reviews": public, "mine": mine and {k: v for k, v in mine.items() if k != "sub"},
                       "canReview": meta.get("owner") != user["sub"], **_summary(reviews)})


def review_job(event, job_id, user):
    meta = _get_json(f"uploads/{job_id}/meta.json")
    if meta is None or not _can_view(meta, user):
        return _resp(404, {"error": "No such recipe"})
    if meta.get("owner") == user["sub"]:
        return _resp(400, {"error": "You can't rate your own recipe"})
    body = _body(event)
    stars = int(body.get("stars") or 0)
    key = f"reviews/{job_id}/{user['sub']}.json"
    if stars == 0:
        _delete(key)
    elif 1 <= stars <= 5:
        _put_json(key, {"sub": user["sub"], "name": user["name"][:60], "stars": stars,
                        "text": _s(body.get("text"), 600).strip(), "at": datetime.now(timezone.utc).isoformat()})
    else:
        return _resp(400, {"error": "Stars must be 1 to 5"})
    _put_json(f"ratings/{job_id}.json", _summary(_reviews(job_id)))
    return get_reviews(job_id, user)


# ---------------------------------------------------------------- favourites
def _fav_ids(sub):
    return [i for i in (_get_json(f"favs/{sub}.json") or {}).get("ids", []) if JOB_ID_RE.match(str(i))]


def list_favs(user):
    ids = _fav_ids(user["sub"])

    def one(job_id):
        meta = _get_json(f"uploads/{job_id}/meta.json")
        if not meta or meta.get("deleted") or not _can_view(meta, user):
            return None
        c = _card(job_id, meta)
        c["isOwner"] = meta.get("owner") == user["sub"]
        return c

    with ThreadPoolExecutor(max_workers=16) as pool:
        cards = [c for c in pool.map(one, ids) if c]
    return _resp(200, {"ids": [c["id"] for c in cards], "recipes": cards})


def fav_job(event, user):
    body = _body(event)
    job_id = str(body.get("id") or "")
    if not JOB_ID_RE.match(job_id):
        return _resp(400, {"error": "Bad job id"})
    ids = _fav_ids(user["sub"])
    if body.get("on"):
        meta = _get_json(f"uploads/{job_id}/meta.json")
        if meta is None or meta.get("deleted") or not _can_view(meta, user):
            return _resp(404, {"error": "No such recipe"})
        if job_id not in ids:
            ids.insert(0, job_id)
    else:
        ids = [i for i in ids if i != job_id]
    _put_json(f"favs/{user['sub']}.json", {"ids": ids[:300]})
    return _resp(200, {"ids": ids[:300]})


# ---------------------------------------------------------------- friends
def _friends(sub):
    d = _get_json(f"friends/{sub}.json") or {}
    for k in ("friends", "in", "out"):
        d.setdefault(k, {})
    return d


def _find_user(email):
    r = cognito.list_users(UserPoolId=USER_POOL_ID, Filter=f'email = "{email}"', Limit=1)
    for u in r.get("Users", []):
        a = {x["Name"]: x["Value"] for x in u.get("Attributes", [])}
        if a.get("sub"):
            return {"sub": a["sub"], "name": a.get("name") or email.split("@")[0], "email": email}
    return None


def _person(sub, info):
    return {"sub": sub, "name": info.get("name", ""), "email": info.get("email", ""), "at": info.get("at"),
            "close": bool(info.get("close"))}


def list_friends(user):
    d = _friends(user["sub"])
    return _resp(200, {k: [_person(s, i) for s, i in d[k].items()] for k in ("friends", "in", "out")})


def friend_request(event, user):
    email = (_body(event).get("email") or "").strip().lower()
    if not EMAIL_RE.match(email):
        return _resp(400, {"error": "bad_email"})
    if email == user["email"]:
        return _resp(400, {"error": "self"})
    other = _find_user(email)
    if other is None:
        return _resp(404, {"error": "not_found"})
    me, them = _friends(user["sub"]), _friends(other["sub"])
    now = datetime.now(timezone.utc).isoformat()
    me_info = {"name": user["name"], "email": user["email"], "at": now}
    other_info = {"name": other["name"], "email": email, "at": now}
    if other["sub"] in me["friends"]:
        return list_friends(user)
    if other["sub"] in me["in"]:  # they already asked us: that's a yes
        me["in"].pop(other["sub"]); them["out"].pop(user["sub"], None)
        me["friends"][other["sub"]] = other_info; them["friends"][user["sub"]] = me_info
    else:
        me["out"][other["sub"]] = other_info; them["in"][user["sub"]] = me_info
    _put_json(f"friends/{user['sub']}.json", me)
    _put_json(f"friends/{other['sub']}.json", them)
    return list_friends(user)


def friend_respond(event, user):
    body = _body(event)
    other = body.get("sub") or ""
    me = _friends(user["sub"])
    if not SUB_RE.match(other) or other not in me["in"]:
        return _resp(404, {"error": "No such request"})
    them = _friends(other)
    info = me["in"].pop(other)
    them["out"].pop(user["sub"], None)
    if body.get("accept"):
        me["friends"][other] = info
        them["friends"][user["sub"]] = {"name": user["name"], "email": user["email"], "at": datetime.now(timezone.utc).isoformat()}
    _put_json(f"friends/{user['sub']}.json", me)
    _put_json(f"friends/{other}.json", them)
    return list_friends(user)


def friend_remove(event, user):
    other = _body(event).get("sub") or ""
    if not SUB_RE.match(other):
        return _resp(400, {"error": "Bad id"})
    me, them = _friends(user["sub"]), _friends(other)
    for k in ("friends", "in", "out"):
        me[k].pop(other, None); them[k].pop(user["sub"], None)
    _put_json(f"friends/{user['sub']}.json", me)
    _put_json(f"friends/{other}.json", them)
    return list_friends(user)


def friend_close(event, user):
    body = _body(event)
    other = body.get("sub") or ""
    me = _friends(user["sub"])
    if not SUB_RE.match(other) or other not in me["friends"]:
        return _resp(404, {"error": "not_friends"})
    me["friends"][other]["close"] = bool(body.get("close"))
    _put_json(f"friends/{user['sub']}.json", me)
    return list_friends(user)


def friend_recipes(sub, user):
    if not SUB_RE.match(sub or ""):
        return _resp(400, {"error": "Bad id"})
    info = _friends(user["sub"])["friends"].get(sub)
    if info is None:
        return _resp(404, {"error": "not_friends"})
    close = _is_close(sub, user["sub"])
    recipes = [c for c in _list(f"index/users/{sub}/") if c.get("audience") != "close" or close]
    return _resp(200, {"friend": _person(sub, info), "recipes": recipes})


# ---------------------------------------------------------------- "Ask Dadi" chatbot (retrieval-augmented)
APP_GUIDE = [
    ("How to record a recipe", "Open Record. Pick the language dadi will speak. Press the big mic button and let her cook and talk "
     "normally. You can Pause and Resume. Tap 'Mark this moment' to snap a photo of an important step. Press Stop and then "
     "'Turn it into a recipe'. Amazon Transcribe writes down her words and the AI turns them into a recipe card in a few minutes."),
    ("Languages", "The whole website works in 11 Indian languages: English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, "
     "Odia, Punjabi, Tamil and Telugu. Change it from the language menu at the top. Any recipe can be read in another "
     "language with the language menu on the recipe page."),
    ("Sharing and community", "Recipes are private at first. On a recipe you own press 'Share with community' so everyone can see "
     "it in Community. Friends can see your private recipes. Add friends on the Friends page with their email."),
    ("Video recording", "On Record, turn on 'Also record video'. The app keeps a picture every few seconds, so when dadi says "
     "'itna' and shows the amount with her hand, the AI looks at her hand and estimates it (marked as an estimate)."),
    ("YouTube videos", "On Record choose 'YouTube link' and paste a public cooking video link. The AI watches it and writes a "
     "recipe card with real measures in your language."),
    ("Festivals", "Open Festivals to see dishes for Diwali, Sankranti, Holi, Eid, Onam, Christmas and more. On your own recipe "
     "tap festival tags to add it to a festival. The home page shows festivals coming up soon."),
    ("Shopping list", "On a recipe press 'Shopping list'. Choose how many people, tick items as you buy them, copy the list for "
     "WhatsApp, or open each item on Amazon Grocery."),
    ("Ask a recipe", "Don't know how to make a dish and dadi never taught it? Open 'Ask a recipe' in the menu, type the dish "
     "(rava laddu) or what is in your kitchen (potatoes, onion, curd). The AI writes a full recipe with steps and timers right away. "
     "It is NOT saved and never mixed with your family's recipes; you can add it to the shopping list or print it."),
    ("Family cookbook", "On My recipes press 'Family cookbook'. Pick recipes and a family name and it makes a printable book "
     "with a cover and contents. Use 'Save as PDF' in the print window."),
    ("Kitchen alarm", "When a step's timer ends, an alarm keeps ringing and says the step is done until you press Stop "
     "(or say 'stop' in hands-free mode)."),
    ("Close friends", "On the Friends page tap the star next to a friend to make them a close friend. On your recipe choose "
     "'Who can see it: Only close friends' so only they can open it; 'All friends' lets every friend see it."),
    ("Written recipes", "Have a recipe in a notebook or a message? On Record choose 'Type or paste', paste the text in any "
     "language, pick the language you want, and the AI turns it into a recipe card."),
    ("Friend requests", "When someone sends you a friend request you see a red dot on Friends and a message. Open Friends to accept it."),
    ("Fixing a recipe", "If a word was heard wrong, open 'What dadi said' on the recipe page, press 'Fix the words' and the AI "
     "rewrites the recipe. You can also edit the recipe by hand with 'Edit'. If a recipe is stuck on Writing, open it and press "
     "Try again, or Delete it."),
    ("Cooking mode", "On a recipe press 'Cook hands-free'. Each step is read aloud in an Indian voice. Say 'next', 'back' or "
     "'repeat', or tap the buttons. Timers start from the step's time."),
    ("Ratings, reviews and favourites", "In Community you can give a recipe 1-5 stars and write a review. Tap the heart to keep a "
     "recipe in Favourites."),
    ("Andaaz words", "Dadi's measures like 'thoda sa' (a little, about 1/2 tsp), 'ek mutthi' (a fistful, about 1/4 cup), "
     "'chutki' (a pinch) and 'jitna lage' (as needed) are turned into amounts a first-timer can measure."),
]
_recipe_cache = {}
WORD_RE = re.compile(r"[\w\u0900-\u0DFF]+", re.UNICODE)
STOP = set("a an the is are was of to in on for and or with how what which do does can i my me you your it this that "
           "make made recipe recipes dish please tell about".split())


def _words(text):
    return [w for w in WORD_RE.findall((text or "").lower()) if len(w) > 1 and w not in STOP]


def _recipe_cached(job_id):
    hit = _recipe_cache.get(job_id)
    if hit and time.time() - hit[0] < 300:
        return hit[1]
    r = _get_json(f"recipes/{job_id}.json")
    _recipe_cache[job_id] = (time.time(), r)
    return r


def _recipe_text(r):
    ings = "; ".join(f"{i.get('name', '')} {i.get('measure', '')}".strip() for i in r.get("ingredients", []))
    steps = " ".join(f"{n + 1}. {s.get('title', '')}: {s.get('instruction', '')}" for n, s in enumerate(r.get("steps", [])))
    tips = " ".join(r.get("dadi_tips", []))
    nu = r.get("nutrition") or {}
    return (f"{r.get('title', '')} ({r.get('dish_en', '')} {r.get('title_native', '')}). Category: {r.get('category', '')}. "
            f"Serves {r.get('serves', '')}, time {r.get('total_time', '')}. {r.get('story', '')} Ingredients: {ings}. "
            f"Steps: {steps} Dadi's tips: {tips} Allergens: {', '.join(r.get('allergens', []))}. "
            f"Healthier: {' '.join(r.get('healthier', []))} Nutrition per serving: {nu.get('calories', '')}, protein "
            f"{nu.get('protein', '')}, carbs {nu.get('carbs', '')}, fat {nu.get('fat', '')}.")


def _retrieve(user, question, job_id=None, k=4):
    """Find the recipes and help notes that best match the question (simple keyword search, like BM25-lite)."""
    ids = []
    for prefix in (f"index/users/{user['sub']}/", "index/community/"):
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=prefix):
            ids += [o["Key"].rsplit("/", 1)[-1].removesuffix(".json") for o in page.get("Contents", [])]
    ids = [i for i in dict.fromkeys(ids) if JOB_ID_RE.match(i)][:80]
    with ThreadPoolExecutor(max_workers=16) as pool:
        recipes = dict(zip(ids, pool.map(_recipe_cached, ids)))
    q = set(_words(question))
    scored = []
    for rid, r in recipes.items():
        if not r:
            continue
        title = set(_words(f"{r.get('title', '')} {r.get('dish_en', '')} {r.get('title_native', '')} {r.get('category', '')}"))
        body = _words(_recipe_text(r))
        score = 3 * len(q & title) + sum(1 for w in body if w in q) / (1 + len(body) / 200)
        if score > 0:
            scored.append((score, rid, r))
    scored.sort(key=lambda x: -x[0])
    docs = []
    if job_id and JOB_ID_RE.match(job_id):
        meta = _get_json(f"uploads/{job_id}/meta.json")
        r = _recipe_cached(job_id)
        if meta and r and _can_view(meta, user):
            docs.append({"id": job_id, "title": r.get("title", ""), "text": _recipe_text(r), "current": True})
    for _, rid, r in scored:
        if len(docs) >= k:
            break
        if all(d["id"] != rid for d in docs):
            docs.append({"id": rid, "title": r.get("title", ""), "text": _recipe_text(r)})
    guide = sorted(APP_GUIDE, key=lambda g: -len(q & set(_words(g[0] + " " + g[1]))))[:3]
    return docs, [{"title": t, "text": x} for t, x in guide]


def chat(event, user):
    try:
        body = json.loads(event.get("body") or "{}")
    except ValueError:
        return _resp(400, {"error": "Bad JSON"})
    message = str(body.get("message") or "").strip()[:800]
    if not message:
        return _resp(400, {"error": "Say something"})
    lang = body.get("lang") if body.get("lang") in LANGS else "en"
    history = [{"role": "user" if h.get("role") == "user" else "assistant", "text": str(h.get("text") or "")[:800]}
               for h in (body.get("history") or [])[-6:] if isinstance(h, dict)]
    docs, guide = _retrieve(user, message + " " + " ".join(h["text"] for h in history[-2:] if h["role"] == "user"),
                            body.get("jobId"))
    payload = {"action": "chat", "message": message, "history": history, "lang": lang, "docs": docs, "guide": guide,
               "name": user.get("name", "")}
    try:
        out = chat_client.invoke(FunctionName=AGENT_FUNCTION, InvocationType="RequestResponse",
                                 Payload=json.dumps(payload, ensure_ascii=False).encode())
        res = json.loads(out["Payload"].read() or b"{}")
    except Exception as e:  # noqa: BLE001 - a slow or failed AI should never break the page
        print(f"chat failed: {e!r}")
        return _resp(200, {"answer": "", "error": "busy", "sources": []})
    sources = [{"id": d["id"], "title": d["title"]} for d in docs if d["id"] in (res.get("used") or [])]
    return _resp(200, {"answer": res.get("answer", ""), "error": res.get("error", ""), "sources": sources,
                       "dish": str(res.get("dish") or "")[:80]})


def ideas(event, user):
    """'Ask for a recipe': the AI writes any recipe on the spot. It is shown once and never saved."""
    try:
        body = json.loads(event.get("body") or "{}")
    except ValueError:
        return _resp(400, {"error": "Bad JSON"})
    ask = str(body.get("ask") or "").strip()[:300]
    if len(ask) < 2:
        return _resp(400, {"error": "Say a dish"})
    lang = body.get("lang") if body.get("lang") in LANGS else "en"
    # real family recipes for the same dish come first: "a family on Andaaz Se makes this"
    family = []
    try:
        q = {w for w in _words(ask) if len(w) > 2}
        for d in _retrieve(user, ask, k=6)[0]:
            if q & set(_words(d["title"])):
                family.append({"id": d["id"], "title": d["title"]})
    except Exception as e:  # noqa: BLE001
        print(f"ideas: family search skipped: {e!r}")
    try:
        out = chat_client.invoke(FunctionName=AGENT_FUNCTION, InvocationType="RequestResponse",
                                 Payload=json.dumps({"action": "idea", "ask": ask, "lang": lang}, ensure_ascii=False).encode())
        res = json.loads(out["Payload"].read() or b"{}")
    except Exception as e:  # noqa: BLE001
        print(f"ideas failed: {e!r}")
        res = {"error": "busy"}
    return _resp(200, {"recipe": res.get("recipe"), "error": res.get("error", ""), "family": family[:3]})


def save_idea(event, user):
    """Keep an 'Ask a recipe' answer in My recipes. It is marked as an AI recipe (source 'ai'), never as dadi's."""
    body = _body(event)
    r = body.get("recipe") if isinstance(body.get("recipe"), dict) else None
    if not r or not r.get("steps"):
        return _resp(400, {"error": "No recipe"})
    lang = body.get("lang") if body.get("lang") in LANGS else (r.get("lang") if r.get("lang") in LANGS else "en")
    lst = lambda v, n: [x for x in (v if isinstance(v, list) else [])][:n]
    steps = []
    for st in lst(r.get("steps"), 20):
        if not isinstance(st, dict):
            continue
        try:
            mins = max(0.0, min(float(st.get("minutes") or 0), 600.0))
        except (TypeError, ValueError):
            mins = 0.0
        steps.append({"title": _s(st.get("title"), 120), "instruction": _s(st.get("instruction"), 1500), "dadi_quote": "",
                      "dadi_quote_tr": "", "cues": [], "start_seconds": 0, "moment_index": None,
                      "duration": (f"{mins:g} min" if mins else "")})
    recipe = {
        "lang": lang, "source": "ai", "title": _s(r.get("title"), 120) or "Recipe", "dish_en": _s(r.get("dish_en"), 120),
        "title_native": "", "story": _s(r.get("intro"), 800), "serves": _s(r.get("serves"), 40), "total_time": _s(r.get("total_time"), 40),
        "category": r.get("category") if r.get("category") in ("breakfast", "main", "side", "snack", "sweet", "drink", "pickle", "other") else "other",
        "ingredients": [{"name": _s(g.get("name"), 120), "name_en": _s(g.get("name_en"), 120), "measure": _s(g.get("measure"), 60),
                         "andaaz": "", "andaaz_tr": "", "confidence": "said", "note": ""}
                        for g in lst(r.get("ingredients"), 40) if isinstance(g, dict) and g.get("name")],
        "steps": steps, "dadi_tips": [_s(x, 300) for x in lst(r.get("tips"), 6)], "ask_dadi": [],
        "allergens": [_s(x, 40) for x in lst(r.get("allergens"), 10)], "healthier": [], "festivals": [], "transcript": [],
    }
    job_id = uuid.uuid4().hex
    meta = _new_meta({"title": recipe["title"], "cook": _s(body.get("cook"), 60) or "AI", "lang": lang,
                      "ownerName": body.get("ownerName")}, job_id, user, "ai")
    _put_json(f"recipes/{job_id}.json", recipe)
    _save_new(meta)
    return _resp(200, {"jobId": job_id, "status": "ready"})


def photo_job(event, job_id, user):
    """Photos of a written recipe (a notebook page, a letter): the AI reads the handwriting, then writes the recipe card."""
    body = _body(event)
    if _get_json(f"uploads/{job_id}/meta.json") is not None:
        return _resp(409, {"error": "Already started"})
    pages = [k for k in (body.get("pages") or [])[:6]
             if isinstance(k, str) and re.fullmatch(r"uploads/" + job_id + r"/page-\d{1,2}\.jpg", k)]
    if not pages:
        return _resp(400, {"error": "no_pages"})
    meta = _new_meta(body, job_id, user, "photo")
    meta["pages"] = pages
    _save_new(meta)
    _invoke_agent({"action": "photo", "jobId": job_id})
    return _resp(202, {"jobId": job_id, "status": "cooking"})


# ---------------------------------------------------------------- dish photos from YouTube
YOUTUBE_API_KEY = os.environ.get("YOUTUBE_API_KEY", "")
_YT_NORM = re.compile(r"[^a-z ]")


def _yt_words(x):
    return _YT_NORM.sub(" ", re.sub(r"\(.*?\)", "", (x or "").lower())).split()


def _youtube_search(q):
    import urllib.request
    url = "https://www.googleapis.com/youtube/v3/search?" + urllib.parse.urlencode({
        "part": "snippet", "type": "video", "maxResults": 8, "regionCode": "IN", "safeSearch": "strict",
        "q": f"{q} recipe", "key": YOUTUBE_API_KEY})
    with urllib.request.urlopen(url, timeout=8) as r:
        return json.loads(r.read()).get("items", [])


def pick_video(q, items):
    """The first video whose title names the dish (all its words, else one long word). Never a random video."""
    words = [w for w in _yt_words(q) if len(w) > 2 and w != "recipe"]
    vids = [(i.get("id", {}).get("videoId", ""), " ".join(_yt_words(i.get("snippet", {}).get("title", "")))) for i in items]
    vids = [(v, t) for v, t in vids if re.fullmatch(r"[\w-]{11}", v or "")]
    for v, t in vids:
        if words and all(w in t for w in words):
            return v
    for v, t in vids:
        if any(len(w) > 4 and w in t for w in words):
            return v
    return ""


def dish_photo(event):
    q = re.sub(r"\s+", " ", ((event.get("queryStringParameters") or {}).get("q") or "")).strip()[:80]
    if not q or not YOUTUBE_API_KEY:
        return _resp(200, {"video": ""})
    slug = re.sub(r"[^a-z0-9]+", "-", q.lower()).strip("-")[:80] or "x"
    key = f"photos/yt-v1/{slug}.json"
    hit = _get_json(key)
    if hit is not None and (hit.get("video") or time.time() - hit.get("at", 0) < 7 * 86400):
        return _resp(200, {"video": hit.get("video", "")})
    try:
        video = pick_video(q, _youtube_search(q))
    except Exception as e:  # noqa: BLE001 - quota used up or YouTube busy: no photo this time, the website uses Wikipedia
        print(f"YouTube search failed for {q!r}: {e!r}")
        return _resp(200, {"video": ""})
    s3.put_object(Bucket=BUCKET, Key=key, Body=json.dumps({"video": video, "at": int(time.time())}).encode(), ContentType="application/json")
    return _resp(200, {"video": video})


def handler(event, context):
    route = event.get("routeKey", "")
    params = event.get("pathParameters") or {}
    job_id = params.get("id")
    if job_id is not None and not JOB_ID_RE.match(job_id):
        return _resp(400, {"error": "Bad job id"})
    try:
        if route == "GET /config":
            return public_config()
        if route == "GET /i18n/{lang}":
            return ui_text(params.get("lang"))
        user = _user(event)
        if not user["sub"]:
            return _resp(401, {"error": "Please sign in"})
        if route == "GET /photo":
            return dish_photo(event)
        if route == "POST /ideas":
            return ideas(event, user)
        if route == "POST /ideas/save":
            return save_idea(event, user)
        if route == "POST /jobs/{id}/photo":
            return photo_job(event, job_id, user)
        if route == "POST /jobs":
            return create_job(event)
        if route == "POST /jobs/{id}/start":
            return start_job(event, job_id, user)
        if route == "GET /jobs/{id}":
            return get_job(job_id, user, (event.get("queryStringParameters") or {}).get("lang"))
        if route == "POST /jobs/{id}/translate":
            return translate_job(event, job_id, user)
        if route == "POST /jobs/{id}/share":
            return share_job(event, job_id, user)
        if route == "POST /jobs/{id}/delete":
            return delete_job(job_id, user)
        if route == "GET /me/recipes":
            return _resp(200, {"recipes": _list(f"index/users/{user['sub']}/")})
        if route == "GET /community":
            return _resp(200, {"recipes": _list("index/community/")})
        if route == "POST /jobs/{id}/edit":
            return edit_job(event, job_id, user)
        if route == "POST /jobs/{id}/rewrite":
            return rewrite_job(event, job_id, user)
        if route == "POST /jobs/{id}/retry":
            return retry_job(job_id, user)
        if route == "POST /jobs/{id}/cover":
            return cover_job(job_id, user)
        if route == "GET /jobs/{id}/reviews":
            return get_reviews(job_id, user)
        if route == "POST /jobs/{id}/review":
            return review_job(event, job_id, user)
        if route == "POST /jobs/{id}/youtube":
            return youtube_job(event, job_id, user)
        if route == "POST /jobs/{id}/festivals":
            return festivals_job(event, job_id, user)
        if route == "POST /jobs/{id}/text":
            return text_job(event, job_id, user)
        if route == "POST /friends/close":
            return friend_close(event, user)
        if route == "POST /chat":
            return chat(event, user)
        if route == "GET /me/favs":
            return list_favs(user)
        if route == "POST /favs":
            return fav_job(event, user)
        if route == "GET /friends":
            return list_friends(user)
        if route == "POST /friends/request":
            return friend_request(event, user)
        if route == "POST /friends/respond":
            return friend_respond(event, user)
        if route == "POST /friends/remove":
            return friend_remove(event, user)
        if route == "GET /friends/{sub}/recipes":
            return friend_recipes(params.get("sub"), user)
        return _resp(404, {"error": "Not found"})
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        return _resp(400, {"error": str(e)})
