# Showcase Scout

Coach evaluation app for Triple Crown Sports showcase events. College coaches pick the team they're watching, add players on the fly (jersey number and/or name), and score them 1–5 on fixed metrics. Evaluations roll up into a director dashboard ranked by average composite, used to pick players for a showcase game.

- Spec: [PRD-showcase-scout.md](PRD-showcase-scout.md)
- Design tokens: [UI_STYLE_GUIDE.md](UI_STYLE_GUIDE.md)
- UI prototype (source of truth for layout): [showcase-scout.jsx](showcase-scout.jsx)

## Stack

Next.js (App Router, TypeScript, plain CSS) · Cloud Firestore (offline persistence) · Firebase Auth (passwordless email link) · firebase-admin in Route Handlers · zod · Vercel.

## Setup

### 1. Firebase project

1. Create a project at <https://console.firebase.google.com>.
2. **Firestore**: create a database (Native mode, production rules).
3. **Authentication** → Sign-in method → enable **Email/Password**, then enable **Email link (passwordless sign-in)** under it.
4. Authentication → Settings → **Authorized domains**: add `localhost` and your Vercel domain.
5. Project settings → General → Your apps → add a **Web app**; copy the config values.
6. Project settings → Service accounts → **Generate new private key** (used by scripts and API routes).

### 2. Environment

```bash
cp .env.local.example .env.local
# fill in the NEXT_PUBLIC_FIREBASE_* values from the web app config
# fill in FIREBASE_ADMIN_* from the service-account JSON
# (private_key goes on one line with \n escapes, in quotes)
```

### 3. Install, deploy rules, seed

```bash
npm install

# deploy security rules + indexes (requires firebase CLI: npm i -g firebase-tools)
firebase login
firebase use <your-project-id>
firebase deploy --only firestore

# seed the event + 16 teams (idempotent)
npm run seed
```

### 4. Run

```bash
npm run dev
```

Open <http://localhost:3000>, sign in with your email (magic link), and you're a coach.

### 5. Grant the director role

The director must sign in to the app once first, then:

```bash
npm run set-director -- director@email.com
```

They pick up the role on next sign-in (or token refresh). The **Director** button then appears in the app bar on the team list.

## Deploy (Vercel)

1. Push to GitHub; import the repo in Vercel (Pro plan for commercial use).
2. Add every variable from `.env.local` in Vercel → Project → Settings → Environment Variables. Paste `FIREBASE_ADMIN_PRIVATE_KEY` with literal `\n` escapes.
3. Add the production domain to Firebase Auth authorized domains.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run seed` | Create event doc + 16 teams (skips existing) |
| `npm run set-director -- <email>` | Set `role: "director"` custom claim |

## Notes

- **Offline**: Firestore persistent local cache is enabled; saves succeed locally and sync when connectivity returns. A "Pending sync" badge shows in the app bar while writes are queued.
- **Privacy**: coaches can only read their own evaluations; the director reads all (enforced by `firestore.rules`).
- **Merging duplicates**: director dashboard → Merge repoints all evaluations from the duplicate onto the canonical player via `POST /api/merge` (admin SDK, director-only).
- **CSV export**: `GET /api/export` (director-only), one row per skill score.
