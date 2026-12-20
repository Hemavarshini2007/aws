# अंदाज़ से · Andaaz Se

Record your dadi making gajar ka halwa and turn her running commentary into a recipe a first-timer can follow, keeping the cues that matter.

**AWS tools used:** Amazon S3 · Amazon Transcribe · Strands Agents (on Amazon Bedrock) · AWS Lambda · API Gateway · Amplify Hosting

```
Browser (record / upload, mark moments + photos)
   │ 1. POST /jobs  ──► Lambda (api) ──► presigned S3 upload URLs
   │ 2. PUT audio + photos ──────────────► S3  uploads/{id}/...
   │ 3. POST /jobs/{id}/start ──► Lambda ──► Amazon Transcribe (Hindi + English)
   │                                           │ writes transcripts/{id}.json
   │                                           ▼
   │                         S3 event ──► Lambda (Strands agent + Bedrock)
   │                                           │ writes recipes/{id}.json
   │ 4. GET /jobs/{id} (polls) ◄───────────────┘
```

**How it handles "the hard part"** (matching what she says to what she does):
- **Moments.** While recording, you tap **✦ Mark moment** when she gestures or says "itna" / "aise", and can attach a photo. Each moment is timestamped against the audio.
- **Transcribe** runs with `IdentifyMultipleLanguages` (`hi-IN` + `en-IN`), so Hinglish works, and returns a timestamp for every word.
- **The Strands agent** gets the timestamped transcript and the moments. It has two tools:
  - `andaaz_to_measure` converts *thoda sa, mutthi, katori, chutki…* into estimates.
  - `moments_near` finds the photos and notes that belong to each step.
  It returns a typed `Recipe` (Pydantic structured output). Each ingredient keeps her words *and* an estimate, with a confidence label. Steps keep her cues (look / smell / sound / touch). Anything the mic couldn't capture goes into **"Ask Dadi next time"**.
- **The website** lets you tap any step to *hear her say it* (it jumps to that point in the audio). It also has a full-screen **Cook mode** that keeps the screen awake.

---

## Folder layout

```
andaaz-se/
├── backend/
│   ├── template.yaml                 # AWS SAM: S3, 2 Lambdas, HTTP API, IAM
│   └── functions/
│       ├── api/app.py                # create job / start Transcribe / status
│       └── recipe_agent/app.py       # Strands agent → recipe JSON
│           requirements.txt          # strands-agents
└── frontend/                         # static site, no build step
    ├── index.html  how.html  record.html  recipes.html  recipe.html
    ├── styles.css  common.js  record.js  recipes.js  recipe.js
    ├── config.js                     # ← paste your API URL here
    └── sample.js                     # demo recipe (works without AWS)
```

---

## Step 0: Try the UI right now (no AWS needed)

```bash
cd andaaz-se/frontend
```
```bash
python3 -m http.server 8000
```
Open http://localhost:8000 and click **See a sample recipe**. While `API_URL` in `config.js` is empty, the site runs in demo mode.

## Step 1: Install the tools (one time)

1. An **AWS account**. Use the credits from the hackathon if you have them.
2. **AWS CLI v2**: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html
3. **AWS SAM CLI**: https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html
4. **Python 3.14**. SAM builds with the same Python version as the Lambda runtime.

Then log in. In the AWS console, go to IAM → Users → your user → Security credentials → Create access key. Then run:
```bash
aws configure
```
Enter the key, the secret, and a region. Use **us-east-1** or **us-west-2**: both have Transcribe and Bedrock Claude models.

## Step 2: Turn on the Bedrock model

AWS console → **Amazon Bedrock** → **Model catalog** → open the Anthropic Claude model → request or enable access (it's usually instant). The template defaults to `global.anthropic.claude-sonnet-4-6`, which is the Strands default. If the catalog shows a newer Claude, such as Claude Opus 5.5, copy its **inference profile ID** and pass it as `ModelId` in Step 3.

## Step 3: Deploy the backend

```bash
cd andaaz-se/backend
```
```bash
sam build
```
```bash
sam deploy --guided
```
Answers for `--guided`: Stack name `andaaz-se` · region (the one you chose) · `ModelId` press Enter (or paste your ID) · `LanguageOptions` press Enter (`hi-IN,en-IN`) · "Allow SAM CLI IAM role creation" **Y** · "ApiFunction has no authentication. Is this okay?" **y** (×3) · Save to config **Y**.

When it finishes, copy the **ApiUrl** output, for example `https://abc123.execute-api.us-east-1.amazonaws.com`.

> To redeploy after a code change, run `sam build && sam deploy` (no `--guided` needed).
> If `sam build` complains about the Python version, run `sam build --use-container` (needs Docker).

## Step 4: Connect the website

Edit `frontend/config.js`:
```js
window.ANDAAZ_CONFIG = { API_URL: "https://abc123.execute-api.us-east-1.amazonaws.com" };
```
Test locally again with `python3 -m http.server 8000`. The microphone works on `localhost`.

## Step 5: Host it with Amplify (gets you HTTPS, which the phone mic needs)

1. Zip the **contents** of `frontend/`: index.html etc. must be at the root of the zip.
2. AWS console → **AWS Amplify** → *Create new app* → **Deploy without Git** → drag the zip → Save and deploy.
3. Open the `https://….amplifyapp.com` link on your phone and record in the kitchen.

## Step 6: Try it end to end

1. Enter the dish and the cook, tap the red button, and talk through cooking something, even 2 minutes of it.
2. Tap **✦ Mark moment** a few times and add a photo to one.
3. Stop, then tap **Turn into a recipe**. You'll see *Uploading → Listening → Agent writing → Ready* (usually 1–3 minutes).

## Debugging

| Symptom | Where to look |
|---|---|
| Stuck on "Listening" | AWS console → Amazon Transcribe → Transcription jobs → `andaaz-<id>` |
| Stuck on "Agent writing" / "Couldn't make the recipe" | CloudWatch → Log groups → `/aws/lambda/andaaz-se-RecipeAgentFunction-…` |
| `AccessDeniedException` from Bedrock | Step 2: model access isn't enabled in this region, or the ModelId is wrong |
| Upload fails (CORS) | Make sure `API_URL` has no trailing slash and the stack deployed fine |

```bash
sam logs -n RecipeAgentFunction --stack-name andaaz-se --tail
```

## Cost and cleanup

A few test recordings cost cents: Transcribe is about $0.024/min, plus Bedrock tokens. S3 files expire after 30 days. To delete everything:
```bash
aws s3 rm s3://andaaz-se-<ACCOUNT_ID>-<REGION> --recursive
```
```bash
sam delete --stack-name andaaz-se
```

## Ideas if you have time left

- Add **Amazon Polly** to read steps aloud in Cook mode.
- **Cognito** sign-in plus a DynamoDB "family cookbook" of saved recipes.
- Send the moment photos to a Bedrock vision model so the agent can *see* "this colour".
- More languages: add `ta-IN,te-IN,mr-IN,bn-IN,gu-IN` to `LanguageOptions`.
