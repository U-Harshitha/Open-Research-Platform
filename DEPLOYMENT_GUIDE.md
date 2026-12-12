# Deploying Open Research Nexus

It runs the same way as the Hangman game: **Render** hosts it, and the portfolio on
**Vercel** proxies a path to it.

```
harshitha-upadhyayula.vercel.app/research  ──(Vercel rewrite)──►  open-research-nexus.onrender.com/research   (static React site)
                                                                         │
                                                         browser calls   ▼
                                                  open-research-nexus-api.onrender.com/api/*                (Flask → Groq + OpenAlex)
Firebase (research-e9734): Auth, Firestore, Storage — called directly from the browser.
```

## Launch checklist

Things only the Firebase/GitHub account owner can do. Without the first two, the live site
falls back to saving projects in the browser and Google sign-in fails.

1. **Publish the Firestore rules and indexes** (§3 below). Check: create a project while signed
   in — the editor should say “Saved …”, not “Saved in this browser”.
2. **Authorized domains**: Firebase → Authentication → Settings → Authorized domains → add
   `harshitha-upadhyayula.vercel.app` and `open-research-nexus.onrender.com`.
3. **Sign-in methods**: Google and Email/Password on; Anonymous on if guests should get real accounts.
4. **Optional — publish rules automatically.** In Google Cloud → IAM → Service accounts (project
   `research-e9734`) create an account with the roles *Firebase Rules Admin* and
   *Cloud Datastore Index Admin*, create a JSON key, and paste the whole file into GitHub →
   repository → Settings → Secrets and variables → Actions → New secret named
   `FIREBASE_SERVICE_ACCOUNT`. From then on every merge to `main` tests the rules and publishes
   them (`.github/workflows/ci.yml`). Delete the downloaded key file afterwards.
5. After merging, wait for both Render deploys to finish, then open
   `https://harshitha-upadhyayula.vercel.app/research` and sign in.

Every pull request runs CI: frontend build (with prerendering), a backend start-up check and the
55 security-rule tests.

## 1. Two free API keys
- **Groq** (drafting, review, summaries): <https://console.groq.com/keys>. No card needed.
- **OpenAlex** (real papers for Find): create an account at <https://openalex.org>, then copy the key
  from Settings → API. The free allowance is $1/day of usage, roughly 1,000 searches.

Keep both out of git — Render asks for them. The same Groq key also powers **dictation**
(Whisper speech-to-text). The Stories sources — Open Library, Project Gutenberg (via Gutendex)
and Datamuse — need no keys.

Why these: Groq's free tier gives about 1,000 requests a day on an open model, and Groq says it doesn't
retain prompts by default. Gemini's free tier now allows only a handful of requests a day, Google uses
free-tier prompts to improve its products (not great for unpublished drafts), and search grounding
isn't free. OpenAlex makes Find return papers that exist, with DOIs, instead of model-generated
references. To use Gemini anyway, set `GEMINI_API_KEY` instead of `GROQ_API_KEY` and add
`google-genai` to `backend/requirements.txt`.

## 2. Render (one time)
1. Render → **New → Blueprint** → pick `U-Harshitha/Open-Research-Platform` → branch `main`.
2. It reads `render.yaml` and shows two services. Paste the keys into `GROQ_API_KEY` and `OPENALEX_API_KEY`.
3. **Apply**. The first deploy takes a few minutes.
4. Check the static site's URL in the dashboard. If it is not exactly
   `https://open-research-nexus.onrender.com` (Render adds a suffix when a name is taken):
   - update the second entry of `ALLOWED_ORIGINS` on the API service, and
   - update both `destination` hosts in the portfolio's `vercel.json`.

Every push to `main` redeploys whichever service changed (`buildFilter` in `render.yaml`).

The API caches OpenAlex and story-source responses, limits each visitor (per IP) to a fair number of
AI, dictation and search requests a minute, and stops OpenAlex searches for the day before the free
$1 allowance runs out (cached results keep working). `/api/health` shows cache and budget numbers.

The API is on Render's free plan, so it sleeps after ~15 minutes idle. The workspace pings it
when the assistant panel opens; the first AI request after a quiet spell can take up to a minute.

## 3. Firebase (one time)
Firebase stays on the free **Spark** plan for Auth and Firestore. File **uploads** use Cloud Storage,
which Google now only enables on the pay-as-you-go **Blaze** plan (it still has a free allowance;
set a budget alert). Without Blaze, uploads fail but linking files (Zenodo, OSF, GitHub) works.

In the [Firebase console](https://console.firebase.google.com/project/research-e9734):
- **Authentication → Settings → Authorized domains**: add
  `harshitha-upadhyayula.vercel.app` and `open-research-nexus.onrender.com`.
  Without this, Google sign-in fails with `auth/unauthorized-domain`.
- **Authentication → Sign-in method**: enable **Google** and **Email/Password**.
  Enable **Anonymous** too if you want “Try it as a guest” to create real accounts
  (otherwise guests get a local demo session saved in their browser).
- Deploy the database rules and indexes from this repo — **again after every update that changes
  `firestore.rules` or `firestore.indexes.json`** (the sharing/roles update does: invites, threads,
  reviews, join requests and versions all need new rules and indexes). Either:
  - from any machine with the repo checked out:
    ```bash
    npx firebase-tools deploy --only firestore:rules,firestore:indexes --project research-e9734
    ```
  - or by hand: **Firestore → Rules**, paste the whole of `firestore.rules`, **Publish**; then
    **Firestore → Indexes → Composite → Add index** for each entry in `firestore.indexes.json`
    (or just use the app: when a query needs a missing index, the browser console prints a link
    that creates it in one click).
  Before publishing rule changes you can run the rule tests: `cd tests/firestore && npm install && npm test`.

## 4. Portfolio
Merge the portfolio PR that adds the `/research` rewrites to `vercel.json`. Vercel redeploys on merge.

### Link previews
Pasting a link into LinkedIn, Slack, X, WhatsApp or Discord shows a card with the page's title,
description and image:
- Public pages (Explore, guides, sample projects…) are **prerendered** at build time with their own
  tags (`frontend/scripts/prerender.mjs`), plus `sitemap.xml` and `robots.txt`.
- Real projects are created after the build, so the portfolio sends link-preview **bots** (matched by
  user agent) to the API's `/share/...` endpoint, which reads the public project from Firestore and
  fills in its title and question. Private projects get the generic card. People are unaffected.
- Share images live in `frontend/public/og/`. After changing sample projects, regenerate them with
  `npm run og` (needs a build and Playwright).

Check a card with <https://www.opengraph.xyz> or LinkedIn's Post Inspector.

## Check it
- `https://open-research-nexus-api.onrender.com/api/health` → `"provider": "groq"`
- `https://open-research-nexus.onrender.com/research/` → the site
- `https://harshitha-upadhyayula.vercel.app/research` → the same site, through the portfolio
  (use the address without a trailing slash: the portfolio's proxy doesn't serve `/research/`,
  so links, canonical URLs and the sitemap all use the slash-free form)

## Environment variables

| Service | Variable | Purpose |
|---|---|---|
| static | `VITE_BASE_PATH` | Sub-path the app lives under (default `/research/`) |
| static | `VITE_API_URL` | API URL; Render fills in the API's service name automatically |
| static | `VITE_PORTFOLIO_URL` | “Back to the portfolio” links |
| static | `VITE_PUBLIC_SITE_URL` | Public address used in canonical URLs, share cards and the sitemap |
| api | `GROQ_API_KEY` | Secret, entered in Render |
| api | `GROQ_MODEL` | Default `openai/gpt-oss-120b`; any Groq chat model ID works |
| api | `OPENALEX_API_KEY` | Secret, entered in Render |
| api | `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional alternative to Groq |
| api | `ALLOWED_ORIGINS` | Browser origins allowed by CORS |
| api | `OPENALEX_DAILY_BUDGET` | Daily OpenAlex spend cap in units of $0.001 (default 900 of the free 1,000) |
| api | `STATIC_SITE_URL`, `PUBLIC_SITE_URL` | Where `/share/...` reads built pages from, and the address it links to |
| api | `FIREBASE_PROJECT_ID` | Project whose public documents `/share/p/<id>` reads (default `research-e9734`) |
| api | `FIREBASE_*` | Optional; only used to log searches |

## Alternative: Firebase Hosting
`firebase.json` also serves the build at `https://research-e9734.web.app/research/`
(`./deploy.sh`). If you use it, point the portfolio rewrites there instead and set
`VITE_API_URL` before building.
