# Showcase Scout

Coach evaluation app for Triple Crown Sports showcase events. College coaches pick the team they're watching, add players on the fly (jersey number and/or name), and score them 1–5 on fixed metrics. Evaluations roll up into a director dashboard ranked by average composite, used to pick players for a showcase game.

**No login required** — coaches just open the link. Each device gets an invisible anonymous Firebase session so evaluation counts and the coach column in exports still work.

- Spec: [PRD-showcase-scout.md](PRD-showcase-scout.md) (note: the PRD's email-link auth and director role were dropped in favor of open access)
- Design tokens: [UI_STYLE_GUIDE.md](UI_STYLE_GUIDE.md)
- UI prototype (source of truth for layout): [showcase-scout.jsx](showcase-scout.jsx)

## Stack

Next.js (App Router, TypeScript, plain CSS) · Cloud Firestore (offline persistence) · Firebase Auth (anonymous sessions) · firebase-admin in Route Handlers · zod · Vercel.

## Setup

### 1. Firebase project

1. Create a project at <https://console.firebase.google.com>.
2. **Firestore**: create a database (Native mode, production rules).
3. **Authentication** → Sign-in method → enable **Anonymous**.
4. Project settings → General → Your apps → add a **Web app**; copy the config values.
5. Project settings → Service accounts → **Generate new private key** (used by the seed script and API routes).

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

Open <http://localhost:3000> — you land straight on the team list.

The **Director** button in the app bar opens the dashboard, gated by a shared PIN (`DIRECTOR_PIN` env var — set it locally and in Vercel).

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

## Notes

- **Offline**: Firestore persistent local cache is enabled; saves succeed locally and sync when connectivity returns. A "Pending sync" badge shows in the app bar while writes are queued.
- **Access**: there is no login and no roles for coaches. Firestore rules still require the app's anonymous session, so the database isn't writable by arbitrary REST calls. The director dashboard and its APIs (export, merge, delete) require the shared `DIRECTOR_PIN`.
- **Scoring model**: coaches score 1–5; the composite is a weighted average mapped to the 20–80 scouting scale (1 → 20, 3 → 50, 5 → 80). Pitchers: Velocity 35% (fastball mph rating + speed-gap rating + tunneling), Movement 25%, Command 15%, Mental 25%. Position: Power 30%, Contact 30%, Defense 20%, Mental 20%. Unscored categories renormalize.
- **Dual rubrics**: the scoring screen has a "Scoring as" toggle, so the same player can be evaluated separately as a pitcher and a position player; each rubric ranks as its own row on the dashboard.
- **Leaderboards**: director dashboard → Leaderboards renders printable top-10 boards (velo, movement, overall pitcher, power, contact, overall hitting).
- **Merging duplicates**: director dashboard → Merge repoints all evaluations from the duplicate onto the canonical player (`POST /api/merge`).
- **Deleting**: director dashboard → Delete permanently removes a player, all their evaluations, and any selections (`POST /api/delete-player`).
- **CSV export**: `GET /api/export`, one row per skill score. Timestamps are Mountain time; the Coach column shows the device's anonymous ID (coaches don't enter an email).
