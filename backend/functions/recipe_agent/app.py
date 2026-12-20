"""Andaaz Se recipe agent (Strands Agents; model: Amazon Bedrock or Google Gemini).

Triggered when Amazon Transcribe drops transcripts/{jobId}.json into the bucket.
Reads the timestamped transcript and the moments the user marked while recording,
then a Strands agent turns dadi's running commentary into a structured recipe:
"thoda sa" becomes an estimate, sensory cues ("jab tak rang badal na jaye") are kept,
and anything the microphone could not capture becomes a question to ask her.

The same function also translates a finished recipe into another language on demand
(invoked asynchronously by the API with {"action": "translate", "jobId": ..., "lang": ...}),
and translates the website's own text into a new language the first time someone picks it
({"action": "ui", "lang": ..., "key": ...}).
"""
import json
import os
import re
import threading
import time
import urllib.parse
from typing import Literal, Optional

import boto3
from pydantic import BaseModel, Field
from strands import Agent, tool

BUCKET = os.environ["BUCKET"]
MODEL_PROVIDER = os.environ.get("MODEL_PROVIDER", "bedrock").lower()  # "bedrock" or "gemini"
MODEL_ID = os.environ.get("MODEL_ID", "global.anthropic.claude-sonnet-4-6")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL_ID = os.environ.get("GEMINI_MODEL_ID", "gemini-3.5-flash-lite")
s3 = boto3.client("s3")

# Languages a recipe can be written or read in.
LANGS = {
    "en": "English",
    "hi": "Hindi, written in Devanagari script",
    "bn": "Bengali, written in Bengali script",
    "gu": "Gujarati, written in Gujarati script",
    "kn": "Kannada, written in Kannada script",
    "ml": "Malayalam, written in Malayalam script",
    "mr": "Marathi, written in Devanagari script",
    "or": "Odia, written in Odia script",
    "pa": "Punjabi, written in Gurmukhi script",
    "ta": "Tamil, written in Tamil script",
    "te": "Telugu, written in Telugu script",
}


# ---------------------------------------------------------------- output schema
FESTIVALS = ("sankranti", "pongal", "lohri", "holi", "ugadi", "eid", "raksha_bandhan", "janmashtami", "ganesh_chaturthi",
             "onam", "navratri", "durga_puja", "diwali", "christmas", "birthday", "wedding")


class Ingredient(BaseModel):
    name_en: str = Field(default="", description="Short plain English name for shopping, e.g. 'Carrots', 'Ghee', 'Red chilli powder'")
    name: str = Field(description="Ingredient name in the recipe language, with the name she used in brackets if different, e.g. 'Carrots (gajar)'")
    andaaz: str = Field(description="Her exact words for the amount, e.g. 'thoda sa', 'do mutthi', 'jitna lage'. Empty if she gave none.")
    andaaz_tr: str = Field(default="", description="What `andaaz` means, in the recipe language, if `andaaz` is in a different language; else empty")
    measure: str = Field(description="A REAL amount a first-timer can measure, with a number and a unit, e.g. '1 kg', '2 tbsp', '1/4 tsp', '3 pieces'. Never vague words like 'thoda sa', 'a little' or 'to taste' here: those go in `andaaz`. Units may be written in the recipe language but the number must be there.")
    confidence: Literal["said", "estimated", "guess"] = Field(description="'said' if she gave a real number, 'estimated' from a known andaaz, 'guess' if unclear")
    note: str = Field(default="", description="Short tip about choosing or preparing it")


class Cue(BaseModel):
    sense: Literal["look", "smell", "sound", "touch", "taste", "time"]
    text: str = Field(description="What to watch for, in the recipe language, e.g. 'carrots turn deep orange and look glossy'")


class Step(BaseModel):
    title: str = Field(description="3-6 word title, e.g. 'Roast the carrots in ghee'")
    instruction: str = Field(description="Clear instruction a first-timer can follow")
    dadi_quote: str = Field(default="", description="Her own words from the transcript for this step, kept in the language she spoke")
    dadi_quote_tr: str = Field(default="", description="The meaning of dadi_quote in the recipe language, if she spoke a different language; else empty")
    cues: list[Cue] = Field(default_factory=list, description="The 'how do I know it's done' signals she gave")
    start_seconds: float = Field(description="Timestamp in the recording where she starts this step")
    duration: str = Field(default="", description="Approximate time, e.g. '10-12 min', if known")
    moment_index: Optional[int] = Field(default=None, description="Index of a marked moment/photo that belongs to this step, if any")


class Nutrition(BaseModel):
    calories: str = Field(default="", description="Approximate energy per serving, e.g. 'about 320 kcal'")
    protein: str = Field(default="", description="Approximate grams per serving, e.g. '8 g'")
    carbs: str = Field(default="", description="Approximate grams per serving")
    fat: str = Field(default="", description="Approximate grams per serving")
    fiber: str = Field(default="", description="Approximate grams per serving")
    sugar: str = Field(default="", description="Approximate grams per serving")
    highlights: list[str] = Field(default_factory=list, description="1-3 short notes, e.g. 'Good source of vitamin A from carrots'")


class Recipe(BaseModel):
    title: str
    dish_en: str = Field(default="", description="The usual name of the dish in English letters, as on Wikipedia or a menu, e.g. 'Gajar ka halwa', 'Pesarattu', 'Masala chai'. Used to find a photo.")
    title_native: str = Field(default="", description="Dish name in the language she spoke, in its own script, e.g. 'गाजर का हलवा'")
    story: str = Field(description="2-3 warm sentences introducing the dish as she makes it")
    serves: str
    total_time: str
    ingredients: list[Ingredient]
    steps: list[Step]
    dadi_tips: list[str] = Field(default_factory=list, description="Her secrets and warnings, kept in her voice")
    ask_dadi: list[str] = Field(default_factory=list, description="Questions to ask her about things the microphone could not capture (gestures, 'itna', unclear amounts)")
    category: Literal["breakfast", "main", "side", "snack", "sweet", "drink", "pickle", "other"] = Field(
        default="other", description="What kind of dish this is")
    allergens: list[str] = Field(default_factory=list, description="Common allergens in it, e.g. milk/dairy, ghee, tree nuts, peanuts, wheat/gluten, sesame, mustard, egg, soy. Short words.")
    healthier: list[str] = Field(default_factory=list, description="1-3 gentle tips to make it lower in sugar, salt or oil for someone with diabetes or BP, without losing her taste. Empty if it is already light.")
    nutrition: Nutrition = Field(default_factory=Nutrition, description="Rough nutrition per serving, estimated from the ingredients and amounts")
    festivals: list[str] = Field(default_factory=list, description="Festivals or occasions this dish is traditionally made for (0-3), only if it really is one. Use only these ids: " + ", ".join(FESTIVALS))


# ---------------------------------------------------------------- agent tools
ANDAAZ = {
    "chutki": ("1 chutki / a pinch", "about 1/8 tsp"),
    "chutki bhar": ("a pinch", "about 1/8 tsp"),
    "thoda sa": ("a little", "for spices ~1/2 tsp; for ghee/oil ~1 tbsp; for milk/water ~1/4 cup"),
    "zara sa": ("a tiny bit", "for spices ~1/4 tsp; for liquids ~1 tbsp"),
    "mutthi": ("one fistful", "about 1/3 cup dry nuts or grated ingredient"),
    "do mutthi": ("two fistfuls", "about 2/3 cup"),
    "katori": ("one small steel bowl", "about 3/4 cup (180 ml)"),
    "ek katori": ("one small steel bowl", "about 3/4 cup (180 ml)"),
    "glass": ("one steel glass", "about 1 cup (250 ml)"),
    "chamach": ("one serving spoon", "about 1 tbsp (15 ml)"),
    "bada chamach": ("one large serving spoon", "about 2 tbsp"),
    "chhota chamach": ("one small spoon", "about 1 tsp"),
    "kadchi": ("one ladle", "about 1/3 cup"),
    "swaad anusaar": ("to taste", "start with the smaller amount and taste"),
    "jitna lage": ("as much as it needs", "start small, adjust by taste"),
    "aankh se": ("by eye", "no fixed amount; describe the visual target instead"),
    "ek ubaal": ("one boil", "bring to a rolling boil once, about 2-3 min"),
    "dheemi aanch": ("low flame", "low heat"),
    "tez aanch": ("high flame", "high heat"),
    # Hindi / Marathi in Devanagari
    "थोड़ा": ("a little", "for spices ~1/2 tsp; for ghee/oil ~1 tbsp; for milk/water ~1/4 cup"),
    "थोडा": ("a little", "for spices ~1/2 tsp; for ghee/oil ~1 tbsp; for milk/water ~1/4 cup"),
    "चुटकी": ("a pinch", "about 1/8 tsp"),
    "मुट्ठी": ("one fistful", "about 1/3 cup"),
    "कटोरी": ("one small bowl", "about 3/4 cup (180 ml)"),
    "चम्मच": ("one spoon", "about 1 tbsp (15 ml)"),
    "स्वाद अनुसार": ("to taste", "start with ~1/2 tsp and taste"),
    "थोडं": ("a little (Marathi)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "वाटी": ("one bowl (Marathi)", "about 3/4 cup (180 ml)"),
    "vati": ("one bowl (Marathi)", "about 3/4 cup (180 ml)"),
    # Telugu
    "konchem": ("a little (Telugu)", "for spices ~1/2 tsp; for oil/ghee ~1 tbsp; for liquids ~1/4 cup"),
    "కొంచెం": ("a little (Telugu)", "for spices ~1/2 tsp; for oil/ghee ~1 tbsp; for liquids ~1/4 cup"),
    "chitikedu": ("a pinch (Telugu)", "about 1/8 tsp"),
    "చిటికెడు": ("a pinch (Telugu)", "about 1/8 tsp"),
    "guppedu": ("a fistful (Telugu)", "about 1/3 cup"),
    "గుప్పెడు": ("a fistful (Telugu)", "about 1/3 cup"),
    "gareta": ("a ladle (Telugu)", "about 1/3 cup"),
    "గరిటె": ("a ladle (Telugu)", "about 1/3 cup"),
    "spoonu": ("a spoon", "about 1 tbsp"),
    "రుచికి సరిపడా": ("to taste (Telugu)", "start with ~1/2 tsp and taste"),
    # Tamil
    "konjam": ("a little (Tamil)", "for spices ~1/2 tsp; for oil/ghee ~1 tbsp; for liquids ~1/4 cup"),
    "கொஞ்சம்": ("a little (Tamil)", "for spices ~1/2 tsp; for oil/ghee ~1 tbsp; for liquids ~1/4 cup"),
    "sittikai": ("a pinch (Tamil)", "about 1/8 tsp"),
    "சிட்டிகை": ("a pinch (Tamil)", "about 1/8 tsp"),
    "kai pidi": ("a fistful (Tamil)", "about 1/3 cup"),
    "கைப்பிடி": ("a fistful (Tamil)", "about 1/3 cup"),
    "karandi": ("a ladle (Tamil)", "about 1/3 cup"),
    "கரண்டி": ("a ladle (Tamil)", "about 1/3 cup"),
    "தேவையான அளவு": ("as needed (Tamil)", "start small (~1/2 tsp for salt/spice) and adjust"),
    # Kannada
    "swalpa": ("a little (Kannada)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "ಸ್ವಲ್ಪ": ("a little (Kannada)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "chitike": ("a pinch (Kannada)", "about 1/8 tsp"),
    "ಚಿಟಿಕೆ": ("a pinch (Kannada)", "about 1/8 tsp"),
    "hidi": ("a fistful (Kannada)", "about 1/3 cup"),
    # Malayalam
    "kurachu": ("a little (Malayalam)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "കുറച്ച്": ("a little (Malayalam)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "nulli": ("a pinch (Malayalam)", "about 1/8 tsp"),
    "നുള്ള്": ("a pinch (Malayalam)", "about 1/8 tsp"),
    "pidi": ("a fistful (Malayalam)", "about 1/3 cup"),
    # Bengali
    "olpo": ("a little (Bengali)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "অল্প": ("a little (Bengali)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "ektu": ("a little (Bengali)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "একটু": ("a little (Bengali)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "চিমটি": ("a pinch (Bengali)", "about 1/8 tsp"),
    "mutho": ("a fistful (Bengali)", "about 1/3 cup"),
    # Gujarati / Punjabi / Odia
    "thodu": ("a little (Gujarati)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "થોડું": ("a little (Gujarati)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "chapti": ("a pinch (Gujarati)", "about 1/8 tsp"),
    "ਥੋੜਾ": ("a little (Punjabi)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "ਚੁਟਕੀ": ("a pinch (Punjabi)", "about 1/8 tsp"),
    "tike": ("a little (Odia)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    "ଟିକେ": ("a little (Odia)", "for spices ~1/2 tsp; for oil ~1 tbsp"),
    # English words people mix in
    "a little": ("a little", "for spices ~1/2 tsp; for oil/ghee ~1 tbsp; for liquids ~1/4 cup"),
    "a pinch": ("a pinch", "about 1/8 tsp"),
    "a few": ("a few", "about 6-8 pieces"),
    "konni": ("a few (Telugu)", "about 6-8 pieces"),
    "కొన్ని": ("a few (Telugu)", "about 6-8 pieces"),
    "kuch": ("a few", "about 6-8 pieces"),
    "कुछ": ("a few", "about 6-8 pieces"),
    "pinch": ("a pinch", "about 1/8 tsp"),
    "handful": ("a fistful", "about 1/3 cup"),
    "to taste": ("to taste", "start with ~1/2 tsp and taste"),
}

# The measure a first-timer sees must be a real amount: it must contain a number (any script) or a fraction.
HAS_NUMBER = re.compile(r"[\d½¼¾⅓⅔⅛]")
FIRST_ESTIMATE = re.compile(r"~?\s*(?:about\s+)?(\d+(?:[/.]\d+)?(?:\s*-\s*\d+(?:[/.]\d+)?)?\s*(?:tsp|tbsp|cups?|ml|g|kg|pieces|leaves))")
LIQUID = re.compile(r"oil|ghee|butter|milk|water|curd|cream|tel|doodh|paani|నూనె|నెయ్యి|పాలు|నీళ్ళు|எண்ணெய்|நெய்|பால்|தண்ணீர்|तेल|घी|दूध|पानी", re.I)


def fix_measures(recipe):
    """Safety net after the AI: if a measure is still vague ('thoda sa', 'to taste'), fill in a real estimate."""
    for g in recipe.get("ingredients", []):
        m = str(g.get("measure") or "").strip()
        if HAS_NUMBER.search(m):
            continue
        words = f"{g.get('andaaz') or ''} {m}".lower()
        hit = next((v for k, v in sorted(ANDAAZ.items(), key=lambda kv: -len(kv[0])) if k in words), None)
        est = ""
        if hit:
            text = hit[1]
            liquid = bool(LIQUID.search(str(g.get("name") or "")))
            parts = [x.strip() for x in text.split(";")]
            pick = next((x for x in parts if liquid and re.search(r"oil|ghee|liquid|milk|water", x)), parts[0])
            f = FIRST_ESTIMATE.search(pick)
            est = f.group(1) if f else ""
        if not est:  # a word we don't know: don't invent a number, flag it so the reader asks dadi
            g["confidence"] = "guess"
            continue
        if m and not g.get("andaaz"):
            g["andaaz"] = m  # keep her words visible
        g["measure"] = f"~{est}"
        if g.get("confidence") == "said":
            g["confidence"] = "estimated"
    return recipe


@tool
def andaaz_to_measure(phrase: str) -> str:
    """Convert a traditional Indian kitchen amount (andaaz) into an approximate standard measure.

    Args:
        phrase: The words she used, e.g. 'thoda sa', 'do mutthi', 'ek katori', 'chutki bhar'.
    """
    p = phrase.lower().strip()
    hits = [f"'{k}' = {v[0]} -> {v[1]}" for k, v in ANDAAZ.items() if k in p]
    return "\n".join(hits) if hits else (
        f"No standard conversion for '{phrase}'. Estimate from context, mark confidence 'guess', "
        "and add a question to ask_dadi.")


def make_moments_tool(moments):
    @tool
    def moments_near(seconds: float) -> str:
        """List the moments the user marked (often with a photo) within 45 seconds of a timestamp.
        Use these to attach photos to steps and to learn visual cues the audio missed.

        Args:
            seconds: Timestamp in the recording, in seconds.
        """
        near = [f"moment_index={i} at {m['t']:.0f}s note='{m.get('note','')}' photo={'yes' if m.get('photoKey') else 'no'}"
                for i, m in enumerate(moments) if abs(m["t"] - seconds) <= 45]
        return "\n".join(near) or "No marked moments near that time."
    return moments_near


# ---------------------------------------------------------------- transcript helpers
def _fmt(t):
    t = float(t)
    return f"{int(t // 60):02d}:{int(t % 60):02d}"


def transcript_lines(tj):
    """Turn Transcribe output into '[mm:ss] (lang) text' lines."""
    res = tj["results"]
    lines = []
    if res.get("audio_segments"):
        for seg in res["audio_segments"]:
            txt = seg.get("transcript", "").strip()
            if txt:
                lang = seg.get("language_code", "")
                lines.append(f"[{_fmt(seg['start_time'])} = {float(seg['start_time']):.0f}s]{' (' + lang + ')' if lang else ''} {txt}")
        return lines

    words, start, last_end = [], None, 0.0
    for it in res.get("items", []):
        content = it["alternatives"][0]["content"]
        if it["type"] == "pronunciation":
            st = float(it["start_time"])
            if words and st - last_end > 1.5:
                lines.append(f"[{_fmt(start)} = {start:.0f}s] {' '.join(words)}")
                words, start = [], None
            if start is None:
                start = st
            words.append(content)
            last_end = float(it["end_time"])
        else:
            if words:
                words[-1] += content
            if content in ".?!" and words:
                lines.append(f"[{_fmt(start)} = {start:.0f}s] {' '.join(words)}")
                words, start = [], None
    if words:
        lines.append(f"[{_fmt(start)} = {start:.0f}s] {' '.join(words)}")
    return lines


SYSTEM_PROMPT = """You are Andaaz Se, a patient grandchild who writes down family recipes.
You receive the timestamped transcript of an elder cooking while talking (in any Indian language, often mixed with English words),
plus moments the recorder marked on screen. Write a recipe that someone who has never cooked this dish can follow.

How to work:
- Follow the order she cooks in. Each step's start_seconds must come from the transcript timestamps.
- For every vague amount in ANY language ('thoda sa', 'konchem', 'konjam', 'swalpa', 'mutthi', 'guppedu', 'katori', 'aankh se'),
  call andaaz_to_measure, keep her words in `andaaz`, and put a real number + unit in `measure` (e.g. '1/2 tsp', '2 tbsp').
  `measure` must NEVER be vague words. Even for salt 'to taste', write a starting amount like '1/2 tsp'.
  Scale estimates to the batch size she is cooking.
- Keep the cues that matter: colour, smell, sound, texture, consistency ('jab tak ghee alag na ho jaye').
  These go in `cues`; they matter more than minutes.
- Call moments_near for each step's timestamp; if a marked moment fits the step, set moment_index and use its note as a visual cue.
- When she says 'itna', 'aise', 'ye wala' or otherwise points at something the microphone can't capture,
  do not invent an answer: add a specific question to ask_dadi (and estimate with confidence 'guess' if you must).
- Keep dadi_quote in her own words and script, lightly cleaned. Never make up quotes.
- Ignore chatter that is not about the dish, but keep her tips and warnings in dadi_tips.
- Before writing, read the whole transcript once and list EVERY food item she names, even ones said only once
  or in passing (garlic, a leaf, a pinch of hing). Each one must appear in ingredients. Missing one is the worst mistake.
- Transcripts of regional speech can be noisy. Name each ingredient from HER word, translated literally
  (e.g. Telugu 'chikkudu' is broad beans, 'gongura' is sorrel leaves, 'thotakura' is amaranth leaves); never swap in a
  different, more common vegetable. If you are not sure what her word means, keep her word as the name and add a question to ask_dadi.
- Clean-up first: speech-to-text often mishears kitchen words. Before writing, silently fix words that make no sense in a
  kitchen but sound like a common cooking word: 'tadka/tarka' (tempering), 'chutki' (pinch), 'mutthi' (fistful),
  'katori' (small bowl), 'chammach' (spoon), 'jeera', 'rai', 'hing', 'haldi', 'methi', 'ajwain', 'saunf', 'elaichi',
  'kadi patta', 'imli', 'gur', 'besan', 'sooji', 'kadhai', 'seeti' (pressure cooker whistle), 'dhimi aanch' (low flame),
  Telugu 'popu/talimpu', 'konchem', 'chitikedu', 'guppedu', Tamil 'thalippu', 'konjam', 'kadugu', 'perungayam'
  (e.g. 'cheera' -> 'jeera', 'had the' -> 'haldi', 'think a' -> 'tinka'). Only fix a word when the cooking meaning is
  clearly more likely; quote her words in dadi_quote with these fixes, never with new words she did not say.
- If the family listed their own words, trust those spellings and meanings over your guesses."""


def lang_rule(lang):
    name = LANGS.get(lang, LANGS["en"])
    return (f"\n\nRecipe language: write every reader-facing field (title, story, serves, total_time, ingredient name, "
            f"measure and note, step title, instruction and duration, cue text, dadi_tips, ask_dadi) in {name}. "
            f"Keep `andaaz` and `dadi_quote` exactly in the words and script she used, and put their meaning in {name} "
            f"in `andaaz_tr` and `dadi_quote_tr` when she spoke a different language. Also write allergens, healthier and the nutrition highlights in {name}. Always fill dish_en in English letters and estimate nutrition per serving. Use only the {name} script for {name} text: never mix in letters from other Indian scripts. "
            f"Numbers may stay as digits.")


WRITTEN_NOTE = """

This time there is NO recording: the input below is a recipe someone already WROTE DOWN (a notebook page, a message,
a family note), possibly in another language or a mix of languages. Ignore the rules about timestamps and moments:
set every start_seconds to 0, moment_index to null, and leave dadi_quote / dadi_quote_tr empty unless the text
quotes the cook's own words. Keep the writer's andaaz words (like 'thoda sa') in `andaaz` and estimate `measure`.
Fill in missing steps or amounts only as clearly-marked estimates, and put real doubts in ask_dadi."""


def build_prompt(meta, lines):
    if meta.get("source") in ("text", "photo"):
        return (f"Dish (as named by the writer): {meta.get('title') or 'unknown - work it out from the text'}\n"
                f"Cook: {meta.get('cook') or 'Dadi'}\n"
                + (f"The family's own words: {', '.join(meta.get('words') or [])}\n" if meta.get("words") else "")
                + "\nWritten recipe:\n" + "\n".join(lines)
                + WRITTEN_NOTE + lang_rule(meta.get("lang", "en")))
    moments = "\n".join(f"- moment_index={i} at {m['t']:.0f}s: {m.get('note') or '(no note)'}"
                        f"{' [photo]' if m.get('photoKey') else ''}" for i, m in enumerate(meta.get("moments", []))) or "(none)"
    gestures = meta.get("_gestures") or []
    words = meta.get("words") or []
    family = ("\n\nThe family's own words (spellings to trust, e.g. dish names or what they call things): "
              + ", ".join(words)) if words else ""
    seen = ("\n\nWhat her hands showed on the video (from pictures; use these for 'itna'/'aise' amounts, as 'estimated'):\n"
            + "\n".join(gestures)) if gestures else ""
    return (f"Dish (as named by the recorder): {meta.get('title') or 'unknown - work it out from the transcript'}\n"
            f"Cook: {meta.get('cook') or 'Dadi'}\n\n"
            f"Marked moments:\n{moments}{seen}{family}\n\n"
            f"Transcript:\n" + "\n".join(lines) + lang_rule(meta.get("lang", "en")))


def make_model():
    """The model behind the Strands agent: Amazon Bedrock, or Google Gemini as a backup."""
    if MODEL_PROVIDER == "gemini":
        from strands.models.gemini import GeminiModel
        if not GEMINI_API_KEY:
            raise ValueError("MODEL_PROVIDER is gemini but no GeminiApiKey was given at deploy time.")
        return GeminiModel(client_args={"api_key": GEMINI_API_KEY}, model_id=GEMINI_MODEL_ID,
                           params={"max_output_tokens": 8000})
    from strands.models import BedrockModel
    return BedrockModel(model_id=MODEL_ID, max_tokens=8000)


def make_recipe(meta, lines):
    agent = Agent(
        model=make_model(),
        system_prompt=SYSTEM_PROMPT,
        tools=[andaaz_to_measure, make_moments_tool(meta.get("moments", []))],
        callback_handler=None,
    )
    result = agent(build_prompt(meta, lines), structured_output_model=Recipe)
    return result.structured_output


TRANSLATE_PROMPT = """You translate family recipes. You receive a recipe as JSON. Return the same recipe with every
reader-facing text translated into {lang}: title, story, serves, total_time, ingredient name/measure/note,
step title/instruction/duration, cue text, dadi_tips, ask_dadi, allergens, healthier and the nutrition notes.
Do NOT translate or change: andaaz, dadi_quote, title_native, dish_en, confidence, sense, start_seconds, moment_index, category.
Instead, put the meaning of each andaaz in andaaz_tr and of each dadi_quote in dadi_quote_tr, in {lang}
(leave them empty when the original is already in {lang}).
Keep the same number and order of ingredients, steps and cues. Keep it warm and simple, as a grandchild would write it."""

KEEP_ING = ("andaaz", "confidence", "name_en")
KEEP_STEP = ("dadi_quote", "start_seconds", "moment_index")
KEEP_TOP = ("title_native", "category", "dish_en", "festivals", "source", "youtube", "gestures")


def translate_recipe(job_id, lang):
    """Translate recipes/{id}.json into recipes/{id}.{lang}.json."""
    try:
        if lang not in LANGS:
            raise ValueError(f"Unsupported language {lang}")
        orig = json.loads(s3.get_object(Bucket=BUCKET, Key=f"recipes/{job_id}.json")["Body"].read())
        src = {k: v for k, v in orig.items() if k not in ("transcript", "lang")}
        agent = Agent(model=make_model(), system_prompt=TRANSLATE_PROMPT.format(lang=LANGS[lang]), callback_handler=None)
        out = agent(json.dumps(src, ensure_ascii=False), structured_output_model=Recipe).structured_output.model_dump()
        # Put back the fields that must never change (her words, timestamps, photos).
        for k in KEEP_TOP:
            out[k] = orig.get(k, out.get(k, ""))
        for a, b in zip(out["ingredients"], orig.get("ingredients", [])):
            for k in KEEP_ING:
                a[k] = b.get(k, a[k])
        for a, b in zip(out["steps"], orig.get("steps", [])):
            for k in KEEP_STEP:
                a[k] = b.get(k, a[k])
            for ca, cb in zip(a.get("cues", []), b.get("cues", [])):
                ca["sense"] = cb.get("sense", ca["sense"])
        out["transcript"] = orig.get("transcript", [])
        out["lang"] = lang
        s3.put_object(Bucket=BUCKET, Key=f"recipes/{job_id}.{lang}.json",
                      Body=json.dumps(out, ensure_ascii=False).encode(), ContentType="application/json")
    except Exception as e:
        print(f"Translation to {lang} failed for {job_id}: {e!r}")
        s3.put_object(Bucket=BUCKET, Key=f"recipes/{job_id}.{lang}.error.json",
                      Body=json.dumps({"error": friendly(e)}).encode(), ContentType="application/json")
    return {"ok": True}


UI_PROMPT = """You translate the buttons, labels and sentences of a warm, friendly cooking website called
"Andaaz Se" (it turns a grandmother's cooking into recipes) into {lang}.
You get a JSON object of key -> English text. Reply with ONLY a JSON object with exactly the same keys,
each value translated into {lang}. Rules:
- Keep anything inside curly braces exactly as it is, e.g. {{n}} or {{name}}.
- Keep HTML tags such as <em>, <b>, <br> exactly as they are, and translate the text between them.
- Keep the brand name "Andaaz Se", and words like dadi, nani, andaaz, chutki, mutthi, katori as they are
  (you may write them in the {lang} script).
- Keep emoji and symbols. Use simple everyday words a grandchild would use. No explanations."""

PLACEHOLDER = re.compile(r"\{\w+\}")


def _json_from(text):
    text = text.strip()
    start, end = text.find("{"), text.rfind("}")
    return json.loads(text[start:end + 1])


def translate_ui(lang, key):
    """Translate the website text (ui_en.json, bundled with this function) and cache it in S3."""
    pending = key.rsplit(".", 1)[0] + ".pending"
    try:
        if lang not in LANGS or lang == "en":
            raise ValueError(f"Unsupported language {lang}")
        with open(os.path.join(os.path.dirname(__file__), "ui_en.json"), encoding="utf-8") as f:
            english = json.load(f)
        items, out = list(english.items()), {}
        for i in range(0, len(items), 70):
            chunk = dict(items[i:i + 70])
            for attempt in range(2):
                try:
                    agent = Agent(model=make_model(), system_prompt=UI_PROMPT.format(lang=LANGS[lang]),
                                  callback_handler=None)
                    got = _json_from(str(agent(json.dumps(chunk, ensure_ascii=False))))
                    break
                except Exception as e:
                    print(f"UI chunk {i} attempt {attempt} failed: {e!r}")
                    got = {}
            for k, en in chunk.items():
                v = got.get(k)
                # Fall back to English when a translation is missing or lost a {placeholder}.
                ok = isinstance(v, str) and v.strip() and sorted(PLACEHOLDER.findall(v)) == sorted(PLACEHOLDER.findall(en))
                out[k] = v if ok else en
        s3.put_object(Bucket=BUCKET, Key=key, Body=json.dumps(out, ensure_ascii=False).encode(),
                      ContentType="application/json")
    except Exception as e:
        print(f"UI translation to {lang} failed: {e!r}")
    finally:
        try:
            s3.delete_object(Bucket=BUCKET, Key=pending)
        except Exception:
            pass
    return {"ok": True}


def friendly(e):
    """Turn long AI errors into one clear line for the page."""
    t = str(e)
    if "API_KEY_INVALID" in t or "API key not valid" in t or "PERMISSION_DENIED" in t:
        return "The AI key (Gemini API key) is not valid. Put the correct key into the backend with sam deploy, then press Try again."
    if "RESOURCE_EXHAUSTED" in t or "429" in t or "quota" in t.lower():
        return "The AI's free limit is used up for now. Wait a minute (or use a key from a new Google project), then press Try again."
    if "NOT_FOUND" in t and "model" in t.lower():
        return "The AI model name is wrong. Check GeminiModelId in sam deploy, then press Try again."
    return t[:300]


def _genai():
    """Google's own Gemini client, for looking at pictures and watching YouTube videos."""
    if MODEL_PROVIDER != "gemini" or not GEMINI_API_KEY:
        raise ValueError("Pictures and YouTube videos need the Gemini model (ModelProvider gemini with a GeminiApiKey).")
    from google import genai
    from google.genai import types
    return genai.Client(api_key=GEMINI_API_KEY), types


# words for "this much / like this" in Indian languages: she is probably showing the amount with her hand
GESTURE = re.compile(r"\b(itna|itni|itne|utna|aise|aisa|aese|ye wala|yeh wala|inta|intha|ila|ivvalavu|ippadi|ishtu|heege|ithra|ingane|eto|etota|evdha|ateluku|aatlu)\b"
                     r"|इतना|इतनी|ऐसे|ऐसा|इतकं|ఇంత|ఇలా|ఇన్ని|இவ்வளவு|இப்படி|ಇಷ್ಟು|ಹೀಗೆ|ഇത്ര|ഇങ്ങനെ|এতটা|এতটুকু|এরকম|આટલું|ਇੰਨਾ|ଏତିକି", re.I)
SECS = re.compile(r"=\s*(\d+)s\]")
GESTURE_PROMPT = """A grandmother is cooking and says: "{line}".
Look at her hands, spoon, bowl or the food in this photo. If she is showing an amount (with fingers, palm, a spoon or a bowl),
estimate it as a standard measure (tsp, tbsp, cup, grams or pieces) and say what you see, in one short English line, e.g.
"about 1 tsp - a three-finger pinch of red chilli powder". If no amount is visible, answer exactly: unclear"""


def gesture_notes(meta, lines, job_id):
    """For lines where she says 'itna' / 'aise', look at the video picture taken at that moment."""
    frames = sorted(meta.get("frames") or [], key=lambda f: f["t"])
    if not frames:
        return []
    asks = []
    for line in lines:
        m = SECS.search(line)
        if m and GESTURE.search(line):
            t = int(m.group(1))
            near = min(frames, key=lambda f: abs(f["t"] - t))
            if abs(near["t"] - t) <= 6 and near["key"] not in [a[1]["key"] for a in asks]:
                asks.append((line, near, t))
    notes = []
    try:
        client, types = _genai()
    except Exception as e:
        print(f"No picture reading for {job_id}: {e}")
        return []
    for line, frame, t in asks[:6]:
        try:
            img = s3.get_object(Bucket=BUCKET, Key=frame["key"])["Body"].read()
            out = client.models.generate_content(model=GEMINI_MODEL_ID, contents=[
                types.Part.from_bytes(data=img, mime_type="image/jpeg"),
                GESTURE_PROMPT.format(line=re.sub(r"^\[[^\]]*\]\s*", "", line)[:300])])
            text = (out.text or "").strip().splitlines()[0][:200] if out.text else ""
            if text and text.lower() != "unclear":
                notes.append(f"- at {t}s ({_fmt(t)}): {text}")
        except Exception as e:  # a picture we can't read is not a reason to lose the recipe
            print(f"Picture at {t}s failed for {job_id}: {e!r}")
    return notes


def write_recipe(job_id, meta, lines):
    try:
        if meta.get("frames") and lines:
            meta = {**meta, "_gestures": gesture_notes(meta, lines, job_id)}
        if not lines:
            raise ValueError("The written recipe was empty." if meta.get("source") == "text"
                             else "We could not read any writing in the photos. Try a brighter, straight photo of the page."
                             if meta.get("source") == "photo"
                             else "The recording had no speech we could hear. Try recording closer to the stove.")
        recipe = fix_measures(make_recipe(meta, lines).model_dump())
        recipe["festivals"] = [f for f in dict.fromkeys(recipe.get("festivals") or []) if f in FESTIVALS][:3]
        recipe["transcript"] = lines
        if meta.get("source") in ("text", "youtube", "video", "photo"):
            recipe["source"] = meta["source"]
        if meta.get("youtube"):
            recipe["youtube"] = meta["youtube"]
        if meta.get("_gestures"):
            recipe["gestures"] = meta["_gestures"]
        recipe["lang"] = meta.get("lang", "en") if meta.get("lang") in LANGS else "en"
        s3.put_object(Bucket=BUCKET, Key=f"recipes/{job_id}.json",
                      Body=json.dumps(recipe, ensure_ascii=False).encode(), ContentType="application/json")
    except Exception as e:  # report the failure to the UI instead of leaving it spinning
        print(f"Recipe failed for {job_id}: {e!r}")
        s3.put_object(Bucket=BUCKET, Key=f"recipes/{job_id}.error.json",
                      Body=json.dumps({"error": friendly(e)}).encode(), ContentType="application/json")


def rewrite(job_id):
    """The owner fixed the transcript by hand: write the recipe again from their text."""
    key = f"uploads/{job_id}/transcript-edit.json"
    try:
        meta = json.loads(s3.get_object(Bucket=BUCKET, Key=f"uploads/{job_id}/meta.json")["Body"].read())
        lines = json.loads(s3.get_object(Bucket=BUCKET, Key=key)["Body"].read()).get("lines", [])
    except Exception as e:
        print(f"Rewrite could not start for {job_id}: {e!r}")
        meta, lines = {}, []
    write_recipe(job_id, meta, lines)
    try:
        s3.delete_object(Bucket=BUCKET, Key=key)
    except Exception:
        pass
    return {"ok": True}


def text_lines(job_id):
    text = json.loads(s3.get_object(Bucket=BUCKET, Key=f"uploads/{job_id}/text.json")["Body"].read()).get("text", "")
    return [ln.strip() for ln in str(text).splitlines() if ln.strip()]


def from_text(job_id):
    """A written recipe (typed or pasted) becomes a recipe card, in the language the user picked."""
    try:
        meta = json.loads(s3.get_object(Bucket=BUCKET, Key=f"uploads/{job_id}/meta.json")["Body"].read())
        lines = text_lines(job_id)
    except Exception as e:
        print(f"Written recipe could not start for {job_id}: {e!r}")
        meta, lines = {}, []
    write_recipe(job_id, meta, lines)
    return {"ok": True}


YT_PROMPT = """Watch this cooking video carefully. Write down, in order, everything the cook SAYS and SHOWS that matters
for the recipe: every ingredient, every amount (also amounts shown with the hand, a spoon or a bowl - describe them and
estimate a standard measure), every step, the flame, times, and how they know it is ready (colour, smell, sound, texture).
One line per moment, in this exact format:  [mm:ss = Ns] what is said or shown
Keep spoken words in the language spoken (in its own script), and add a short English note in brackets for anything shown.
Ignore intros, sponsors and requests to subscribe."""


YT_FPS = 0.5          # one picture every 2 seconds is enough for a cooking video (the default is 1 per second)
YT_MAX = "2700s"      # only the first 45 minutes are watched


def _watch_youtube(url):
    """Ask Gemini to watch the video. Long videos are sent at low picture quality and fewer pictures per second,
    so a 30-45 minute video stays inside the free limit (about 3x fewer tokens than the default)."""
    client, types = _genai()
    part = types.Part(file_data=types.FileData(file_uri=url),
                      video_metadata=types.VideoMetadata(fps=YT_FPS, end_offset=YT_MAX))
    cfg = types.GenerateContentConfig(media_resolution=types.MediaResolution.MEDIA_RESOLUTION_LOW)
    for attempt in range(3):
        try:
            return client.models.generate_content(model=GEMINI_MODEL_ID, contents=types.Content(parts=[part, types.Part(text=YT_PROMPT)]),
                                                  config=cfg)
        except Exception as e:  # noqa: BLE001
            busy = "RESOURCE_EXHAUSTED" in str(e) or "429" in str(e) or "503" in str(e) or "UNAVAILABLE" in str(e)
            if attempt < 2 and busy:
                print(f"Gemini busy watching the video, waiting 60s: {e!r}")
                time.sleep(60)   # the free limit is per minute, so waiting a minute usually frees it
                continue
            raise


def from_youtube(job_id):
    """A public YouTube video: Gemini watches it (an official Gemini feature), then the agent writes the recipe."""
    meta, lines = {}, []
    try:
        meta = json.loads(s3.get_object(Bucket=BUCKET, Key=f"uploads/{job_id}/meta.json")["Body"].read())
        out = _watch_youtube(meta["youtube"])
        lines = [ln.strip() for ln in (out.text or "").splitlines() if ln.strip()]
        s3.put_object(Bucket=BUCKET, Key=f"transcripts/{job_id}.youtube.json", Body=json.dumps({"lines": lines}, ensure_ascii=False).encode(),
                      ContentType="application/json")
    except Exception as e:
        print(f"YouTube failed for {job_id}: {e!r}")
        msg = friendly(e)
        if "RESOURCE_EXHAUSTED" in str(e) or "429" in str(e):
            msg = ("This video is too long for the AI's free limit right now. Wait 2 minutes and press Try again, "
                   "or use a shorter video (under 20 minutes works best).")
        elif "private" in msg.lower() or "not found" in msg.lower() or "INVALID_ARGUMENT" in str(e):
            msg = "Gemini could not open this video. It must be a public YouTube video (not private or age-restricted)."
        s3.put_object(Bucket=BUCKET, Key=f"recipes/{job_id}.error.json", Body=json.dumps({"error": msg}).encode(),
                      ContentType="application/json")
        return {"ok": False}
    write_recipe(job_id, meta, lines)
    return {"ok": True}


PAGE_PROMPT = """These are photos of a recipe someone wrote down by hand or printed (a notebook page, a letter, a diary).
It may be in any Indian language or English, or a mix, and may be old or faded. Copy out EVERY word of the recipe exactly as
written, in its original language and script, line by line, in reading order across all the photos. Keep amounts exactly as
written (including words like 'thoda'). Put [?] where a word cannot be read. Do not translate, explain or add anything.
If there is no writing at all, reply with just: NO_TEXT"""


def from_photo(job_id):
    """Photos of a handwritten recipe: Gemini reads the writing (any Indian script), then the agent writes the recipe card."""
    meta, lines = {}, []
    try:
        meta = json.loads(s3.get_object(Bucket=BUCKET, Key=f"uploads/{job_id}/meta.json")["Body"].read())
        client, types = _genai()
        parts = []
        for key in meta.get("pages", [])[:6]:
            try:
                parts.append(types.Part.from_bytes(data=s3.get_object(Bucket=BUCKET, Key=key)["Body"].read(), mime_type="image/jpeg"))
            except Exception as e:  # noqa: BLE001 - a missing page is skipped, the others are still read
                print(f"page {key} missing: {e!r}")
        if not parts:
            raise ValueError("The photos did not upload. Please try again.")
        out = client.models.generate_content(model=GEMINI_MODEL_ID, contents=parts + [PAGE_PROMPT])
        text = (out.text or "").strip()
        lines = [] if text == "NO_TEXT" else [ln.strip() for ln in text.splitlines() if ln.strip()]
        s3.put_object(Bucket=BUCKET, Key=f"uploads/{job_id}/text.json", Body=json.dumps({"text": "\n".join(lines)}, ensure_ascii=False).encode(),
                      ContentType="application/json")
    except Exception as e:
        print(f"Photo reading failed for {job_id}: {e!r}")
        s3.put_object(Bucket=BUCKET, Key=f"recipes/{job_id}.error.json", Body=json.dumps({"error": friendly(e)}).encode(),
                      ContentType="application/json")
        return {"ok": False}
    write_recipe(job_id, meta, lines)
    return {"ok": True}


def retry(job_id):
    """Write the recipe again from the saved transcript (after a failure or a stuck run)."""
    try:
        meta = json.loads(s3.get_object(Bucket=BUCKET, Key=f"uploads/{job_id}/meta.json")["Body"].read())
        if meta.get("source") == "text":
            return from_text(job_id)
        if meta.get("source") == "photo":  # the writing was already read once: reuse it if it was saved
            try:
                if text_lines(job_id):
                    return from_text(job_id)
            except Exception:  # noqa: BLE001
                pass
            return from_photo(job_id)
        if meta.get("source") == "youtube":
            return from_youtube(job_id)
        tj = json.loads(s3.get_object(Bucket=BUCKET, Key=f"transcripts/{job_id}.json")["Body"].read())
        lines = transcript_lines(tj)
    except Exception as e:
        print(f"Retry could not start for {job_id}: {e!r}")
        meta, lines = {}, []
    write_recipe(job_id, meta, lines)
    return {"ok": True}


def _with_deadline(event, context, work):
    """Run the work, but if the AI is still busy just before Lambda's time limit (usually because the
    AI's free limit was reached and it keeps retrying), save a clear error so the page can offer "Try again"."""
    left = (context.get_remaining_time_in_millis() / 1000 - 20) if context else None
    result = {}
    th = threading.Thread(target=lambda: result.update(out=work()), daemon=True)
    th.start()
    th.join(timeout=left)
    if th.is_alive():
        job_id, lang = event.get("jobId"), event.get("lang")
        msg = "The AI took too long to answer. Its free limit may be used up. Wait a minute and press Try again."
        if job_id and JOB_RE.match(job_id):
            key = f"recipes/{job_id}.{lang}.error.json" if event.get("action") == "translate" and lang else f"recipes/{job_id}.error.json"
            s3.put_object(Bucket=BUCKET, Key=key, Body=json.dumps({"error": msg}).encode(), ContentType="application/json")
        print(f"Gave up waiting: {event.get('action') or 'recipe'} {job_id}")
        return {"ok": False}
    return result.get("out", {"ok": True})


# ---------------------------------------------------------------- "Ask Dadi" chatbot
class ChatAnswer(BaseModel):
    answer: str = Field(description="Your reply to the user, short and warm, in the requested language")
    used: list[str] = Field(default_factory=list, description="ids of the recipes from CONTEXT that your answer used")
    dish: str = Field(default="", description="If the user wants to know how to make a dish that is NOT in CONTEXT, that dish's "
                      "name in English letters (e.g. 'Rava laddu'), so the website can offer the full recipe. Otherwise empty.")


CHAT_PROMPT = """You are "Dadi", the friendly helper inside Andaaz Se, a website where grandchildren record their grandmother
cooking and it becomes a recipe card. Answer questions about cooking, the recipes given in CONTEXT, substitutions,
nutrition, allergens, and how to use the website.
Rules:
- Ground your answer in CONTEXT. When you talk about a recipe, use its real amounts and steps from CONTEXT and put its id in `used`.
- If CONTEXT does not have the answer, say so kindly and give general home-cooking advice, clearly marked as general.
- If the user asks HOW TO MAKE a dish that is not in CONTEXT, do NOT write a vague recipe. Say in one or two sentences that the
  family collection doesn't have it yet, and that the button below opens the full recipe with exact amounts and steps
  ("Ask a recipe"). Fill `dish` with the dish name.
- Never invent a family recipe that is not in CONTEXT. Never give medical diagnoses; for health questions suggest a doctor.
- Use the andaaz_to_measure tool when the user asks what words like 'thoda sa' or 'ek mutthi' mean.
- Keep it short: at most 120 words, simple sentences, a short list if it helps. No markdown headings.
- Reply only in {lang_name}."""


def chat(event):
    lang = event.get("lang") if event.get("lang") in LANGS else "en"
    ctx = []
    for d in event.get("docs", [])[:5]:
        tag = " (the recipe the user is looking at now)" if d.get("current") else ""
        ctx.append(f"[recipe id={d.get('id')}]{tag}\n{str(d.get('text', ''))[:3000]}")
    for g in event.get("guide", [])[:3]:
        ctx.append(f"[help: {g.get('title')}]\n{g.get('text')}")
    history = "\n".join(f"{'User' if h.get('role') == 'user' else 'Dadi'}: {h.get('text', '')}" for h in event.get("history", [])[-6:])
    prompt = (f"CONTEXT:\n" + ("\n\n".join(ctx) or "(nothing found)") + f"\n\nCONVERSATION SO FAR:\n{history or '(new chat)'}"
              f"\n\nUser: {event.get('message', '')}")
    agent = Agent(model=make_model(), system_prompt=CHAT_PROMPT.format(lang_name=LANGS[lang].split(",")[0]),
                  tools=[andaaz_to_measure], callback_handler=None)
    out = agent(prompt, structured_output_model=ChatAnswer).structured_output
    ids = {d.get("id") for d in event.get("docs", [])}
    return {"answer": out.answer.strip(), "used": [i for i in out.used if i in ids], "dish": (out.dish or "").strip()[:80]}


def _chat_safely(event, context):
    """The website waits for this answer, so stop after ~22 s with a friendly message."""
    result = {}

    def work():
        try:
            result["out"] = chat(event)
        except Exception as e:  # noqa: BLE001
            print(f"chat error: {e!r}")
            result["out"] = {"answer": "", "error": friendly(e)}

    th = threading.Thread(target=work, daemon=True)
    th.start()
    th.join(timeout=22)
    return result.get("out") or {"answer": "", "error": "busy"}


class IdeaIngredient(BaseModel):
    name: str = Field(description="Ingredient name in the requested language")
    name_en: str = Field(default="", description="The same ingredient in simple English (for shopping search)")
    measure: str = Field(description="A real amount with a number and unit, e.g. '1 cup', '2 tbsp', '1/2 tsp'. Never vague.")


class IdeaStep(BaseModel):
    title: str = Field(description="2-4 word step name")
    instruction: str = Field(description="What to do, clear enough for a first-time cook, with the cue to watch for")
    minutes: float = Field(default=0, description="Minutes this step takes if there is waiting/cooking time, else 0")


class IdeaRecipe(BaseModel):
    ok: bool = Field(description="false if the request is not a food/dish/ingredients request")
    title: str = Field(default="", description="Dish name in the requested language")
    dish_en: str = Field(default="", description="Dish name in English letters")
    intro: str = Field(default="", description="One or two warm sentences about the dish")
    serves: str = Field(default="", description="e.g. '4'")
    total_time: str = Field(default="", description="e.g. '30 min'")
    ingredients: list[IdeaIngredient] = Field(default_factory=list)
    steps: list[IdeaStep] = Field(default_factory=list)
    tips: list[str] = Field(default_factory=list, description="2-4 tips a grandmother would give")
    allergens: list[str] = Field(default_factory=list, description="Common allergens in it (milk, nuts, gluten...)")
    other_ideas: list[str] = Field(default_factory=list, description="3 related dishes the user may like, short names")
    category: str = Field(default="other", description="One of: breakfast, main, side, snack, sweet, drink, pickle, other")


IDEA_PROMPT = """You are the recipe helper inside Andaaz Se, an Indian family-recipe website. The user either names a dish
("rava laddu") or lists what is in their kitchen ("potatoes, onion, curd"). For a dish, write that dish. For ingredients,
choose the single best home-style Indian dish they can make with mostly those things.
Write a dependable, traditional home recipe that a person who has NEVER cooked can follow without asking anyone:
- EVERY ingredient has an exact amount with a number and a unit ('1 cup (180 g)', '2 tbsp', '1/2 tsp', '10 cashews').
  Never 'some', 'a little', 'as needed' or 'to taste' alone (for salt write e.g. '1/2 tsp, adjust to taste').
- Give 6 to 12 numbered steps in the order you cook. Each step says: how much of what goes in (repeat the amount),
  the heat level (low / medium / high flame), how long, and what to look, smell or listen for
  ("roast 1 cup rava in 2 tbsp ghee on low flame for 6-8 minutes, stirring, till it turns light golden and smells nutty").
- Put the waiting/cooking time of each step in `minutes` (0 if none). Include prep (soaking, chopping) as steps too.
- Say how many it makes in `serves` (e.g. '12 laddus' or '4').
Write every reader-facing field in {lang_name} (numbers may stay as digits). If the request is not about food, set ok=false."""

HAS_NUM = re.compile(r"[0-9\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F½¼¾⅓⅔]")


def idea_problems(out):
    """What is still vague in an AI recipe (so it can be sent back once to be fixed)."""
    probs = [f"'{g.name}' has no exact amount" for g in out.ingredients if not HAS_NUM.search(g.measure or "")]
    if len(out.steps) < 4:
        probs.append(f"only {len(out.steps)} steps; give 6-12 detailed steps")
    if sum(1 for s in out.steps if len(s.instruction or "") < 45) > len(out.steps) // 2:
        probs.append("steps are too short; each step needs amounts, flame level, time and what to look for")
    return probs


def idea(event):
    lang = event.get("lang") if event.get("lang") in LANGS else "en"
    agent = Agent(model=make_model(), system_prompt=IDEA_PROMPT.format(lang_name=LANGS[lang].split(",")[0]),
                  callback_handler=None)
    started = time.time()
    out = agent(f"Request: {str(event.get('ask', ''))[:300]}", structured_output_model=IdeaRecipe).structured_output
    probs = idea_problems(out) if out.ok else []
    if probs and time.time() - started < 9:  # one quick fix-up round if there is time before the website gives up
        fixed = agent("Fix these problems and return the whole recipe again: " + "; ".join(probs),
                      structured_output_model=IdeaRecipe).structured_output
        if fixed.ok and len(idea_problems(fixed)) < len(probs):
            out = fixed
    if not out.ok or not out.steps:
        return {"recipe": None, "error": "not_food"}
    r = out.model_dump()
    r["lang"] = lang
    return {"recipe": r}


def _safely(fn, event, empty):
    """The website waits for these answers, so stop after ~22 s with a friendly message."""
    result = {}

    def work():
        try:
            result["out"] = fn(event)
        except Exception as e:  # noqa: BLE001
            print(f"{fn.__name__} error: {e!r}")
            result["out"] = {**empty, "error": friendly(e)}

    th = threading.Thread(target=work, daemon=True)
    th.start()
    th.join(timeout=22)
    return result.get("out") or {**empty, "error": "busy"}


JOB_RE = re.compile(r"^[0-9a-f]{32}$")


def handler(event, context):
    if event.get("action") == "chat":
        return _chat_safely(event, context)
    if event.get("action") == "idea":
        return _safely(idea, event, {"recipe": None})
    return _with_deadline(_job_of(event), context, lambda: _handle(event))


def _job_of(event):
    if event.get("action"):
        return event
    for rec in event.get("Records", []):
        key = urllib.parse.unquote_plus(rec["s3"]["object"]["key"])
        if key.startswith("transcripts/") and key.endswith(".json"):
            return {"jobId": key.split("/")[-1].removesuffix(".json")}
    return {}


def _handle(event):
    if event.get("action") == "retry":
        return retry(event["jobId"])
    if event.get("action") == "text":
        return from_text(event["jobId"])
    if event.get("action") == "photo":
        return from_photo(event["jobId"])
    if event.get("action") == "youtube":
        return from_youtube(event["jobId"])
    if event.get("action") == "rewrite":
        return rewrite(event["jobId"])
    if event.get("action") == "translate":
        return translate_recipe(event["jobId"], event["lang"])
    if event.get("action") == "ui":
        return translate_ui(event["lang"], event["key"])
    for rec in event.get("Records", []):
        key = urllib.parse.unquote_plus(rec["s3"]["object"]["key"])
        if not key.startswith("transcripts/") or not key.endswith(".json"):
            continue
        job_id = key.split("/")[-1].removesuffix(".json")
        try:
            tj = json.loads(s3.get_object(Bucket=BUCKET, Key=key)["Body"].read())
            meta = json.loads(s3.get_object(Bucket=BUCKET, Key=f"uploads/{job_id}/meta.json")["Body"].read())
            lines = transcript_lines(tj)
        except Exception as e:
            print(f"Could not read the transcript for {job_id}: {e!r}")
            meta, lines = {}, []
        write_recipe(job_id, meta, lines)
    return {"ok": True}
