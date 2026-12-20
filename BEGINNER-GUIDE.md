# Andaaz Se: the super-simple setup guide (Gemini version)

Do the steps **in order**. Don't skip any.
"Type this" means: click in the VS Code terminal, paste the line, press **Enter**.

## ✅ Already done
- AWS account created, identity verified, upgraded to the paid plan with a $20 spend limit and $120 credits.
- Region: **Asia Pacific (Sydney) `ap-southeast-2`**. Use only this region, always.
- AI: we use **Google Gemini** inside the Strands agent, because Bedrock is blocked on new AWS accounts.
  Transcribe, S3 and Lambda still run on AWS. (When AWS Support unlocks Bedrock, see the last section.)

## 🆕 Version 10: close friends, written recipes, friend notifications

- **Type or paste** (Record page, third tab): paste a written recipe (notebook, letter, WhatsApp) in any language.
  The AI turns it into a recipe card in the language you pick. No recording needed.
- **Who can see it?** On Record and on every recipe you own: *All my friends*, *Only my close friends*, or *Everyone (Community)*.
- **Close friends:** on the Friends page tap ★ on a friend. "Only my close friends" recipes are hidden from everyone else.
- **Friend request notifications:** a red number on "Friends" (in the menu too) and a message when someone sends you
  a request or accepts yours. It checks every minute.
- The transcript under the recipe no longer shows times like [00:42 = 42s] (hi-IN).

**This version needs a backend deploy** (new routes), the same way as Version 9:
```bash
cd "$HOME/Andaaz Se/backend" && sam build && sam deploy --guided
```

## 🆕 Version 9: Ask Dadi chatbot + calmer cards

- **Ask Dadi** (button at the bottom-right of every page): a RAG chatbot. When you ask something, the backend
  first *retrieves* the recipes that match your question (your recipes + Community, and the recipe you are looking at),
  then the Strands agent (Gemini) *answers using only those recipes* and shows "From: <recipe>" links. It speaks your
  website language, has a 🎤 mic button and a 🔊 read-aloud button.
- Cards no longer flicker while a recipe is being written; Wikipedia photos fade in softly.
- A recipe stuck on "Writing…" can be deleted (🗑 on its card, or Delete on its page). Recipes stuck for 25+ minutes show as failed.
- Allergens now sit on the same line as the ⚠ caution.

**This version needs a backend deploy** (new /chat route):
```bash
cd "$HOME/Andaaz Se/backend" && sam build && sam deploy --guided
```
Answer the questions the same way as before (ModelProvider `gemini`, paste your Gemini key with Ctrl+Shift+V).

## 🆕 Version 5 (the team's Google Doc list)
- Sample recipe only in **Community**; "Record it. Cook it. Enjoy it."; the new love-letter quote; the team's picture on the home page.
- **Favourites:** a ❤ on every card, plus a Favourites tab in My recipes and in Community.
- **Allergy box** inside Ingredients, and a **Nutrition per serving** card (shows on recipes made after this update).
- **Real dish photos** come from Wikipedia automatically by the dish name; otherwise the drawing shows.
- **Indian voices** in hands-free mode (Indian English, and a real Telugu/Hindi/Tamil voice when the phone has one).
- Centred icons, a dropdown arrow moved in from the edge, timers that don't jump, no timings in the transcript, no language chips in Community.
- Friends: "Add a friend" on top, friends below. Soft kitchen borders on every page.
- A **Try again** button for stuck or failed recipes.

## 🆕 Earlier version (the team's change list)
- **Pages:** Home · How it works · My recipes · **Community** · **Friends** · Record. On a phone, the ☰ button opens a side menu with all of them, plus language, night mode and **Sign out** (with an icon).
- **Login:** an 👁 eye button to show or hide the password.
- **Home:** "Taste the tradition. Preserve the memory." The name cycles through 11 Indian scripts, and there's a "Some recipes are never written…" line. No AWS words anywhere on the site.
- **Record:** a **Pause** button, a "where is this dish from" box, an optional photo of the dish, and a glowing record button.
- **Recipe page:**
  - The whole recipe (ingredients, steps, her quotes) is shown in the language you pick.
  - **Edit recipe** button, plus **Fix the words** under the transcript to correct what she said and rewrite the recipe.
  - **⭐ 1–5 star ratings and reviews** on recipes from other people.
  - "Good to know": allergens and a less-sugar/less-oil version.
  - **Hands-free cook mode** (read aloud; say "next", "back" or "repeat").
  - Captions while her voice plays, and timers that flash and beep.
- **Community:** a new olive banner, filter chips, search, and food cards with stars and place.
- **Friends:** add a friend by their email. Once they accept, you can see each other's recipes.
- **🌙 Night kitchen** dark mode (moon button at the top).
- Want a real photo on the home page? Put a photo named **`hero.jpg`** in a new folder **`frontend/img/`**. Leave it out and a drawing shows instead.

**Updating from the old version:** do STEP 7 (`sam build` + `sam deploy`), STEP 8 (paste the new ApiUrl) and STEP 9 (zip + upload) again. Old recipes stay safe.

---

## STEP 1: Put the project in VS Code

1. Download **andaaz-se.zip** and unzip it (right-click → **Extract Here**).
2. VS Code → **File → Open Folder** → choose your project folder.
3. Delete any old copy of the project so you don't mix them up.

The folder must look like this:
```
andaaz-se/
├── BEGINNER-GUIDE.md
├── README.md
├── backend/
│   ├── template.yaml
│   └── functions/
│       ├── api/            → app.py, requirements.txt
│       └── recipe_agent/   → app.py, requirements.txt
└── frontend/
    ├── index.html     → Home page
    ├── how.html       → How it works page
    ├── record.html    → Record page
    ├── recipes.html   → My recipes page (list)
    ├── recipe.html    → one recipe (opens when you tap a recipe)
    ├── styles.css     → the design (must be named styles.css, with an s)
    ├── i18n.js        → all website text in English, Hindi, Telugu, Tamil
    ├── common.js, record.js, recipes.js, recipe.js  → the page logic
    ├── config.js      → your ApiUrl goes here
    └── sample.js      → the sample gajar ka halwa recipe
```

---

## STEP 2: Get a free Gemini key

1. Open **https://aistudio.google.com/apikey** and sign in with your Google (Gmail) account.
2. Click **Create API key**. If it asks for a project, pick the default one or click **Create**.
3. Copy the key (starts with `AIza…`) and paste it into a text file (Ubuntu: **Text Editor**) and save it outside the project folder.

> ⚠️ This key is like a password. Never put it in code, GitHub, WhatsApp or chat.

---

## STEP 3: Open your Management Account

We build everything in the **Management Account**. It has no lock rules.

1. Open **https://settings.aws.com/projects**
2. Scroll to **Management accounts** → click **Centrally manage your organization**.
3. Look at the **top-right corner**. It must say **yashitha-chennupati-Team Management Account**.
   - If it says **New Project**, click it and switch to the Management Account.
4. Next to it, set the region to **Asia Pacific (Sydney)**.

Check the top-right corner like this before **every** AWS step below.

---

## STEP 4: Make your "computer key" (IAM)

This lets VS Code talk to AWS.

1. Open **https://console.aws.amazon.com/iam/home#/users**
   (check the top-right still says **Management Account**).
2. Click **Create user** → User name: `andaaz-dev` → **Next**.
3. Choose **Attach policies directly** → search `AdministratorAccess` → tick it → **Next** → **Create user**.
4. Click **andaaz-dev** in the list → open the **Security credentials** tab.
5. Scroll to **Access keys** → **Create access key**.
6. Choose **Command Line Interface (CLI)** → tick the "I understand" box → **Next** → **Create access key**.
7. Click **Download .csv file** (it goes to your **Downloads** folder). It holds the **Access key** (`AKIA…`) and the **Secret access key**.

> ⚠️ Also a password. Never share it. You can't see the secret again after closing that page.

---

## STEP 5: Install the tools (Ubuntu)

Open the VS Code terminal (**Terminal → New Terminal**). Paste each block (**Ctrl + Shift + V**) and press **Enter**. It may ask for your Ubuntu password: type it (it stays invisible) and press Enter.

**A. Basic helpers**
```bash
sudo apt update && sudo apt install -y python3-pip python3-venv unzip curl zip
```

**B. AWS CLI**
```bash
cd /tmp && curl -o awscliv2.zip https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip && unzip -qo awscliv2.zip && sudo ./aws/install --update && cd -
```

**C. AWS SAM CLI**
```bash
cd /tmp && curl -L -o sam.zip https://github.com/aws/aws-sam-cli/releases/latest/download/aws-sam-cli-linux-x86_64.zip && unzip -qo sam.zip -d sam-installation && sudo ./sam-installation/install --update && cd -
```

**Check they work.** Type each line:
```bash
python3.14 --version
```
```bash
aws --version
```
```bash
sam --version
```
You should see `Python 3.14.x`, `aws-cli/2…` and `SAM CLI, version 1…`.
(The backend runs on **Python 3.14** on AWS, the same version your Ubuntu has.)

---

## STEP 6: Give your key to the laptop

In the VS Code terminal, type:
```
aws configure
```
Answer the 4 questions:
```
AWS Access Key ID:      paste the AKIA... key from the .csv, Enter
AWS Secret Access Key:  paste the secret from the .csv, Enter   (it stays invisible; that's normal)
Default region name:    ap-southeast-2
Default output format:  json
```
Check it:
```
aws sts get-caller-identity
```
You should see an account number. 🎉

---

## STEP 7: Send the backend to AWS

In VS Code, right-click the **backend** folder → **Open in Integrated Terminal**. Then type:
```
sam build
```
Wait for **Build Succeeded** (1–3 minutes).
(The `.csv` from Step 4 is in your **Downloads** folder: open it with the Text Editor to see the keys.) Then type:
```
sam deploy --guided
```
Answer exactly like this:

| It asks | You type |
|---|---|
| Stack Name | `andaaz-se` |
| AWS Region | `ap-southeast-2` |
| Parameter ModelId | just press **Enter** |
| Parameter ModelProvider | `gemini` |
| Parameter GeminiApiKey | paste your Gemini key from Step 2 (stays invisible), **Enter** |
| Parameter GeminiModelId | just press **Enter** |
| Parameter LanguageOptions | just press **Enter** |
| Confirm changes before deploy | `y` |
| Allow SAM CLI IAM role creation | `y` |
| Disable rollback | `n` |
| ApiFunction has no authentication. Is this okay? (may ask 3 times) | `y` each time |
| Save arguments to configuration file | `y` |
| SAM configuration file / environment | just press **Enter** |
| Deploy this changeset? | `y` |

Wait 2–5 minutes. At the end, under **Outputs**, you'll see:
```
Key    ApiUrl
Value  https://abc123xyz.execute-api.ap-southeast-2.amazonaws.com
```
**Copy that link.**

> Changed backend code later? Run `sam build` and then `sam deploy` (no `--guided`).

---

## STEP 8: Connect the website

1. Open `frontend/config.js` and paste your link (**no `/` at the end**):
   ```js
   window.ANDAAZ_CONFIG = {
     API_URL: "https://abc123xyz.execute-api.ap-southeast-2.amazonaws.com",
   };
   ```
2. Save (**Ctrl + S**).
3. Test on your laptop. In the terminal:
   ```bash
   cd ../frontend
   ```
   ```bash
   python3 -m http.server 8000
   ```
4. Open **http://localhost:8000** in Chrome → click **● Record** at the top → type a dish name → tap the red button → talk about cooking for 1 minute → stop → **Turn into a recipe**. It opens the recipe page and shows progress. Wait 1–3 minutes. 🎉 The recipe is also saved under **My recipes**.
5. Stop the little server: click the terminal and press **Ctrl + C**.

---

## STEP 9: Put the website online (Amplify)

**Make the zip.** In the VS Code terminal (inside the **frontend** folder):
```bash
rm -f ~/Desktop/frontend.zip && zip -r ~/Desktop/frontend.zip . -x "*.md"
```
This puts **frontend.zip** on your Desktop.

**Upload it**
1. Open **https://ap-southeast-2.console.aws.amazon.com/amplify/home?region=ap-southeast-2** (check the top-right says **Management Account**).
2. **Create new app** → **Deploy without Git** → **Next**.
3. App name: `andaaz-se` → drag the zip in → **Save and deploy**.
4. In about a minute you get a link like **https://staging.d1abc.amplifyapp.com**. That's your website. Open it on your phone too.

Changed the frontend? Run the zip command again → your app in Amplify → **Deploy updates** → drop the new zip.

---

## STEP 10: Login, 11 languages and the community cookbook

This upgrade adds:
- **Amazon Cognito** sign-in. People sign up with their email, type the 6-digit code they're emailed, and then sign in.
- **11 Indian languages**: English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu.
  - On the Record page you choose **what dadi speaks** and **what language to write the recipe in**.
  - On a recipe you can switch to **any other language** at any time.
- **My recipes** is kept on AWS, so you see the same list on your phone and your laptop.
- **Community cookbook**: tick the box when recording, or tap **Add to community cookbook** on a recipe, and every signed-in person can read it.

**1. Put the new files in.** Download `andaaz-update-login.zip`, then in the VS Code terminal run:
```bash
unzip -o ~/Downloads/andaaz-update-login.zip -d "$HOME/Andaaz Se"
```
This doesn't touch your `config.js` or `samconfig.toml`.

**2. Send the backend to AWS** (this creates Cognito). Run these in order:
```bash
cd "$HOME/Andaaz Se/backend"
```
```bash
sam build
```
```bash
sam deploy
```
When it asks **Deploy this changeset?**, type `y`. Wait for **Successfully updated stack**.

**3. Put the new website online.** Run these in order:
```bash
cd "$HOME/Andaaz Se/frontend"
```
```bash
rm -f ~/Desktop/frontend.zip && zip -r ~/Desktop/frontend.zip . -x "*.md"
```
Then go to Amplify → your app → **Deploy updates** → drop in the new zip.

**4. Try it.**
1. Open your Amplify link. You land on the **Sign in** page.
2. Click **Create an account**, then enter your name, email and a password (8+ characters, with a number).
3. Type the code from your email. Check Spam if you don't see it.
4. Pick your language.
   - English, Hindi, Telugu and Tamil appear straight away.
   - The other 7 take about a minute the **first** time anyone picks them, because the AI translates the website once. After that they're instant for everyone.

Notes:
- Recipes recorded **before** this update won't show in **My recipes**, because they have no owner. Record a new one.
- Cognito's free email sender can send about **50 emails a day**. That's plenty for the hackathon.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| `sam: command not found` / `aws: command not found` | Redo Step 5B/5C. Then close VS Code fully and reopen. |
| `sam build` says *python3.14 not found* or *pip* missing | Run Step 5A again. Check `template.yaml` says `Runtime: python3.14`. |
| `aws sts get-caller-identity` gives an error | Run `aws configure` again and paste the keys carefully. |
| Website stuck on **"Listening…"** | Open **https://ap-southeast-2.console.aws.amazon.com/transcribe/home?region=ap-southeast-2#jobs** → click the newest job → read the error. |
| **"Couldn't make the recipe"** or stuck on **"Agent writing…"** | Open **https://ap-southeast-2.console.aws.amazon.com/cloudwatch/home?region=ap-southeast-2#logsV2:log-groups** → the one with **RecipeAgentFunction** → newest log → read the red error. "API key not valid" means redo Step 7 with the right Gemini key. |
| Signing in says **"Couldn't reach the server"** | Check `config.js` has the right ApiUrl, then re-zip and re-upload to Amplify. Then open the site, press **Ctrl + Shift + R**, and try again. |
| No code in your email | Wait 2 minutes, check **Spam**, or tap **Send the code again**. |
| **"Failed to fetch"** on the website | Check `config.js`: right link, no `/` at the end, file saved. Re-zip and re-upload to Amplify. |

Send a screenshot of any error to Claude and it will tell you what to do.

---

## When the hackathon is over (so nothing keeps running)

In the **backend** folder terminal:
```
sam delete --stack-name andaaz-se
```
Type `y` when asked. If it says the bucket isn't empty: AWS console → **S3** → open the `andaaz-se-…` bucket → **Empty** → type `permanently delete` → then run `sam delete` again.
Also delete the app in **Amplify**, the `andaaz-dev` user in **IAM**, and the key at **https://aistudio.google.com/apikey**.

---

## Later: if AWS Support unlocks Bedrock

1. Bedrock → **Infer → Inference profiles** → copy the Claude model's ID (e.g. `global.anthropic.claude-sonnet-5-5`).
2. In the **backend** terminal: `sam deploy --guided` → **ModelProvider** = `bedrock`, **ModelId** = paste that ID, **GeminiApiKey** = just press Enter.

---

## Version 11: alarm, video, YouTube, festivals, shopping list, family cookbook

**New things**
- **Kitchen alarm:** When a step's timer ends, the screen flashes and a siren keeps ringing. A voice says "Step N is done. Go to the next step." It doesn't stop until you press **Stop alarm** or say "stop" in hands-free mode.
- **Video recording:** On the Record page, turn on **Also record video**. The app keeps a picture every few seconds. When dadi says "itna" or "aise", the AI looks at her hands in the nearest picture and estimates the amount. Those amounts are marked as estimates.
- **YouTube link:** Paste a public YouTube cooking video. The AI watches it and writes a recipe with real measures.
- **Festivals:** A new **Festivals** page (Diwali, Pongal, Eid, Christmas and more). On your own recipe, press **Add to a festival**. The home page shows a "Coming up" card for the next festival.
  - Festivals that follow the moon get approximate dates (≈).
- **Shopping list:** On a recipe, press **Shopping list**. You can:
  - change how many people (amounts scale)
  - tick items off
  - send the list on WhatsApp or copy it
  - use the **Buy** links, which open Amazon Grocery search
- **Family cookbook (PDF):** In My recipes, press **Family cookbook (PDF)**, pick recipes and press **Make the book**. Then press **Print / Save as PDF**. In the print box, choose **Save as PDF** as the destination.

**How to update**
Do the same steps as every update: unzip, copy, `sam build && sam deploy --guided`, zip the frontend, Amplify **Deploy updates**, then Ctrl+Shift+R.

## Version 12

### Better Amazon Transcribe accuracy
- **Custom kitchen vocabularies:** The app gives Amazon Transcribe a list of words people use while cooking, one list per language. The lists hold about 500 words in total, for example *thoda sa, chutki, katori, tadka, jeera, hing, konchem, chitikedu, popu, konjam, thalippu, perungayam*.
  - The first time anyone opens the website after you deploy, the app creates these lists in Amazon Transcribe by itself. It takes Transcribe about 5–10 minutes to get them ready. After that, every recording uses them.
  - To check them: AWS console → **Amazon Transcribe** → **Custom vocabulary** (region Sydney). You'll see `andaaz-kitchen-v1-…` lists. **Ready** means they're in use.
  - If one says **Failed**, the app tries again by itself with a smaller list (`…-lite-…`).
- **AI clean-up:** Before writing the recipe, the AI fixes kitchen words Transcribe misheard (for example "cheera" becomes "jeera").
- **Special words box:** On the Record page you can type your family's own words, like dish names (*gongura, pappu charu*). The AI then spells them the way your family does.

### Ask a recipe
- A new menu item, **Ask a recipe**. Type a dish (*rava laddu*) or what's in your kitchen (*potatoes, onion, curd*), and the AI writes a full recipe with steps right away. It uses the same Gemini key as the chatbot.
- It has step timers with the same ringing alarm, Read aloud, Shopping list and Print.
- It is **not saved** to My recipes, so it never mixes with dadi's recipes. It's marked "AI recipe · not saved".
- If real families on Andaaz Se already have that dish, a link to their version shows at the top.
- **Chatbot → full recipe:** If you ask Ask Dadi how to make a dish your family doesn't have, it shows a **Get the full recipe with amounts** button that opens Ask a recipe with the dish already filled in.
- Ask a recipe always gives exact amounts for every ingredient and 6–12 detailed steps (amount, flame level, time, what to look for). If the AI's answer is vague, it's sent back to be fixed automatically.
- **Save to my recipes (Ask a recipe):** If you like an AI recipe, press **Save to my recipes**. It shows up in My recipes with an **AI recipe** label, so it's never confused with dadi's own recipes. You can share, translate, add to a festival or print it like any other recipe.
- **Photo of a page (Record page):** A new tab. Take a photo of dadi's handwritten notebook page or letter (up to 6 pages). The AI reads the handwriting in any Indian language and turns it into a recipe card in the language you choose. It uses the Gemini key. Amazon's own text reader (Textract) doesn't read Hindi, Telugu or Tamil handwriting.

## Version 13 — new "How it works" look

- The How it works page now has a warm kitchen background (shelves and jars on the left, a window and vegetables on the right), a chef-hat heading with "Capture. Understand. Cook.", new step cards and a dictionary card with leaves.
- The kitchen pictures hide on phones so the text stays readable.
- Version 13 also includes everything from Version 12 (Ask a recipe, Save to my recipes, Photo of a page, kitchen words for Transcribe).

## Version 14 — kitchen background on every page

- The warm kitchen background from How it works is now on every page (home, login, my recipes, community, friends, festivals, ask a recipe, record, recipe, shopping, cookbook).
- On smaller laptop screens and phones the side pictures hide so nothing covers the text. They never print.

## Version 15 — long YouTube videos

- Long videos (30–45 minutes) used to fail with "the halwa stuck to the pan" because they used up Gemini's free per-minute limit.
- Now the video is watched at lower picture quality and one picture every 2 seconds (about 3x less), and if Gemini is busy it waits a minute and tries again (up to 2 times).
- Only the first 45 minutes of a video are used. Under 20 minutes works best.
- This is a backend-only change: run `sam build` and `sam deploy` (no Amplify upload needed if you already uploaded v14).

## Version 16 — more real dish photos

- If Wikipedia has no photo for a dish, the app now also looks in Wikimedia Commons (the free photo library behind Wikipedia).
- It only uses a photo whose file name mentions the dish, so it never shows a random picture. Logos, maps and posters are skipped.
- Old "no photo found" answers saved in the browser are forgotten, so every recipe is checked again.
- If nothing is found anywhere, the drawing stays.

## Version 17 — dish photos from YouTube

- Recipes made from a YouTube video now show that video's own picture (no key needed).
- Other recipes can show a picture from a YouTube video of the same dish. For that the backend needs a free **YouTube Data API key**:
  1. Open https://console.cloud.google.com/apis/library/youtube.googleapis.com (sign in with your Google account; pick or create a project).
  2. Click **Enable**.
  3. Open https://console.cloud.google.com/apis/credentials → **+ Create credentials** → **API key**. Copy it.
  4. Run `sam deploy --guided` and paste it (Ctrl+Shift+V) at **Parameter YouTubeApiKey**. Never put it in a file or a chat.
- The key stays on the server. Each dish is searched only once and remembered, so the free limit (about 100 new dishes a day) is plenty.
- Only a video whose title names the dish is used. With no key, or when nothing matches, the app uses Wikipedia / Wikimedia, then the drawing.

## Version 18 — new home page, simple background elsewhere

- The home page now has the big kitchen scene (dadi and granddaughter, speech bubbles, recipe card) blending into the page on the right, with leaves in the corner.
- All other pages are back to the simple cream background (the kitchen side pictures from v13/v14 are removed). The How it works cards stay as they were.
- Includes everything from v15–v17 (long YouTube videos, Wikimedia photos, YouTube photos).

## Version 19 — sharper home picture

- The home page kitchen picture is now twice as big (1354 px wide), sharpened with an AI upscaler, with slightly richer colours, so it looks clear on laptop screens.
- Website-only change: make the frontend zip and Deploy updates in Amplify. No sam deploy needed.

## Version 20 — sharp speech bubbles on the home picture

- The words in the speech bubbles were part of the picture, so they looked blurry. They are now real text on top of the picture (sharp at any size), and they pop in one by one and float gently.
- Website-only change: frontend zip + Deploy updates in Amplify.

## Version 21 — clearer home picture

- The home kitchen picture was redone with a stronger AI upscale (4x, then shrunk to 1800 px for extra crispness), with local contrast so the shelves, jars, vegetables and window are clearer, and less fading at the edges.
- The far background (window, shelves) is soft-focus in the original picture on purpose (like a camera photo), so it stays a little soft; the people, food and bubbles are sharp.
- Website-only change.

## Version 22 — the clearer home picture

- The home picture now uses the clearer picture you sent (bright tiled wall, sharper shelves and window), upscaled 4x with AI and shrunk to 1800 px. The speech bubbles stay as sharp real text.
- Website-only change.

## Version 23 — kitchen background back on How it works

- The kitchen pictures on both sides (shelves, jars, spoons on the left; window, flowers, vegetables on the right) and the warm wall colour are back, on the How it works page only.
- Home page and all other pages are unchanged from v22.
- Website-only change.

## Version 24 — lighter How it works page

- The How it works wall colour is lighter and the kitchen pictures are softer in colour (same sharpness), so the writing stands out more.
- Website-only change.

## Version 25 — even lighter How it works page

- The wall colour is almost white-cream and the kitchen pictures are faded to about half, so the writing is clearly the main thing. Same sharpness. Website-only change.

## Version 26 — kitchen pictures never mix with the text

- On How it works the kitchen pictures now stay in the empty space beside the content and never go behind the cards or the dictionary table. On smaller screens (under 1180 px) they hide.
- The cards and the dictionary table are solid cream (not see-through), so nothing shows through the words.
- Website-only change.

## Version 27 — kitchen background on Ask a recipe

- Ask a recipe now has the same light kitchen background as How it works (pictures beside the content, never behind it; hidden on smaller screens).
- Website-only change.

## Version 28 — no skyline strip on Ask a recipe

- The little brown "skyline" strip at the bottom of Ask a recipe is removed. Website-only change.

## Version 29 — no skyline strip anywhere

- The brown skyline strip at the bottom is removed from every page. Website-only change.
