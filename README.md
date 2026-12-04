# Open Research Nexus

🚀 **AI-Powered Research Collaboration Platform**

A real-time research collaboration platform built with React, Python Flask and Firebase. AI help runs on Groq's free tier, and Find searches real papers on OpenAlex.

## ✨ Features

### Writing together
- **Live co-editing** with presence, comments and a chat room per project
- **Share links with roles** — editor, commenter or viewer; change or remove people any time
- **Versions** — save a labelled snapshot, compare any two word by word, restore
- **Archive or delete** projects (delete asks you to type the title)
- **Updates inbox** — chat, comments, join requests, new versions of projects you follow, new citations

### For research
- **Reference manager** — add by DOI, import BibTeX/RIS (Zotero, Mendeley, EndNote), cite in the text,
  APA / MLA / Chicago / IEEE, one-click bibliography, export .bib/.ris
- **Maths, tables and figures** — LaTeX equations (KaTeX), tables and figures with automatic numbering and captions
- **OpenAlex library** — real papers, authors, citation trends; AI assistant on Groq's free tier

### For stories
- **Scene board** — chapters as columns, drag scenes between them, filter by POV or status, jump into the draft
- **Character & world wiki** — `@mention` entries in the draft, hover cards, a relationship map
- **Writing goals** — daily word goal, streaks, sprint timer and a distraction-free focus mode

### In the open
- **Explore** lists real public projects (plus labelled samples); follow them, ask questions in threads,
  write reviews (optionally anonymous), offer to help on open calls
- **Link previews and SEO** — every public page has its own title, description and share image;
  sitemap.xml and robots.txt are generated at build time
- **Backend guard rails** — response caching, per-IP rate limits and a daily OpenAlex budget

## 🚀 Getting Started

### Prerequisites
- Node.js (v18 or higher)
- Python (v3.8 or higher)
- Firebase project with Firestore and Storage enabled
- Free Groq and OpenAlex API keys (see DEPLOYMENT_GUIDE.md)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/U-Harshitha/Open-Research-Platform.git
   cd Open-Research-Platform
   ```

2. **Install Frontend Dependencies**
   ```bash
   cd frontend
   npm install
   ```

3. **Install Backend Dependencies**
   ```bash
   cd ../backend
   pip install -r requirements.txt
   ```

4. **Configure Environment Variables**
   
   Create `.env` in the backend directory:
   ```env
   GOOGLE_APPLICATION_CREDENTIALS=./firebase-service-account.json
   FIREBASE_PROJECT_ID=your-project-id
   GROQ_API_KEY=your-groq-key
   OPENALEX_API_KEY=your-openalex-key
   ALLOWED_ORIGINS=http://localhost:3000
   FLASK_ENV=development
   ```

5. **Add Firebase Service Account**
   - Download your Firebase service account JSON
   - Place it in `backend/firebase-service-account.json`

6. **Frontend config (optional)**
   - Copy `frontend/.env.example` to `frontend/.env.local` to set the AI service URL, base path or portfolio link
   - Firebase web config lives in `frontend/src/config/firebase.js` (overridable with `VITE_FIREBASE_*`)

### Running the Application

1. **Start the Backend Server**
   ```bash
   cd backend
   python ai_service_api.py
   ```
   Server runs on `http://localhost:5000`

2. **Start the Frontend Development Server**
   ```bash
   cd frontend
   npm run dev
   ```
   Application runs on `http://localhost:3000/research/`

## 📖 Usage

### Getting Started
1. Open `http://localhost:3000/research/` in your browser
2. Sign in using Google, email/password, or continue as guest
3. Create your first research document
4. Invite collaborators and start researching together!

### Key Features
- **Document Creation**: Click the "+" button to create new documents
- **AI Assistant**: Use the AI Assistant for research help and writing assistance
- **File Upload**: Upload research documents, images, and media files
- **Collaboration**: Share documents and work together in real-time
- **Analytics**: View document insights and research metrics


## 🌍 Going live

Same setup as the Hangman game: a **Render Blueprint** (`render.yaml`) deploys the static site
and the Flask API, and the portfolio's Vercel rewrites serve it at
`harshitha-upadhyayula.vercel.app/research`. Step by step: **[DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)**.

## 🗺️ Site map

| Route | What it is |
|---|---|
| `/research/` | Landing page |
| `/research/explore` | Discover projects by field, stage, and who's seeking collaborators |
| `/research/p/:slug` | Project page: abstract, CRediT contributors, open questions, data & materials, open reviews, versions, BibTeX |
| `/research/library` | Research: OpenAlex papers (filters, references, cited-by, citations per year, watch for new citations), authors, topic trends. Stories: comparable titles (Open Library), classics (Gutenberg), Words (Datamuse) |
| `/research/collaborate` | Open calls for expertise across disciplines |
| `/research/guides` | Short guides for first-time research writers |
| `/research/u/:handle` | Researcher profile |
| `/research/new` | Start a project from a template |
| `/research/join/:token` | Accept a share link |
| `/research/workspace` | Editor with real-time sync, comments, per-project chat, dictation, AI assistant, materials and insights |
| `/research/workspace/inbox` | Mail-style Updates: chat, comments and new citations of watched papers |

### Two modes: Research and Stories
A switch in the header flips the whole site between **Research** (papers, CRediT roles, OpenAlex)
and **Stories** (fiction, poetry and memoir: genres, drafts, beta notes, remixes, Open Library).
Same engine and accounts; each mode has its own vocabulary, templates, sample content and theme.
Opening a project switches to its mode. `?mode=stories` in any URL selects it too.

Explore, Collaborate and project pages show real public projects from Firestore, alongside
clearly labelled **sample data** (`frontend/src/data/samples.js`) that visitors can switch off.

## 🧪 Tests

- **Security rules**: `cd tests/firestore && npm install && npm test` runs 55 checks of
  `firestore.rules` (roles, invites, threads, reviews, requests, versions, chat) against the
  Firestore emulator. Needs Java.
- **Emulator mode for the app**: build with `VITE_FIREBASE_EMULATORS=1 VITE_FIREBASE_PROJECT_ID=demo-orn`
  and run `firebase emulators:start --only auth,firestore` to try multi-user flows locally without
  touching the real project.
