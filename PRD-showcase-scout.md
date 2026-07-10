# PRD — Showcase Scout
**Coach evaluation app for Triple Crown Sports showcase events**
Version 1.0 · July 2026 · Status: Ready for implementation

---

## 1. Overview

Showcase Scout is a mobile-first web application used by college coaches attending Triple Crown Sports softball showcase events. Coaches select the team they are watching, enter players on the fly (jersey number and/or name — rosters are NOT known ahead of time), and score each player on a fixed set of evaluation metrics. All evaluations roll up into a director dashboard, ranked by composite score, which the event director uses to select players for a showcase game.

A working UI prototype exists at `showcase-scout.jsx` (single React component, in-memory state). **The visual design, screen flow, component layout, and scoring logic in that file are the source of truth for the UI.** This PRD specifies how to turn it into a production app. A separate `UI_STYLE_GUIDE.md` defines all design tokens; both files should be placed in the repo root for reference.

### Goals
1. A coach can go from opening the app to submitting a scored evaluation in under 60 seconds.
2. Works reliably on a phone at a ballfield with poor connectivity (offline-tolerant writes).
3. The event director sees a live, ranked list of all evaluated players and can export it.
4. Zero pre-event data entry beyond the team list.

### Non-goals (v1)
- No native mobile app (responsive web only).
- No pre-loaded player rosters or registration integration.
- No coach-to-coach messaging, photos, or video.
- No multi-event switching UI (one active event, configurable via env var).
- No editing of submitted evaluations (coaches submit a new evaluation instead; multiple evals per player are expected and averaged).

---

## 2. Users and roles

| Role | Access | How assigned |
|---|---|---|
| `coach` | Select teams, add players, submit evaluations, see only their own submitted evaluations | Default role on sign-up |
| `director` | Everything a coach can do, plus: director dashboard, merge duplicate players, export CSV, manage showcase selections | Firebase custom claim `role: "director"`, set via admin script (see §9) |

Authentication is required for all screens. Coaches sign in with **email link (passwordless magic link)** — no passwords at a ballfield.

---

## 3. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js 14+ (App Router, TypeScript)** | `npx create-next-app@latest showcase-scout --typescript --app --no-tailwind` — plain CSS per style guide, no Tailwind, no UI library |
| Hosting | **Vercel** (Pro plan — commercial use) | Auto-deploy from GitHub `main` |
| Database | **Cloud Firestore** (Native mode) | Realtime listeners + built-in offline persistence |
| Auth | **Firebase Authentication** — Email link (passwordless) sign-in method | Custom claims for `director` role |
| Server SDK | **firebase-admin** (Node) | Used only in Next.js Route Handlers / server actions for: setting custom claims, CSV export, merge operation |
| Client SDK | **firebase** (v10+ modular) | `initializeApp` in `lib/firebase.ts`; enable offline persistence with `persistentLocalCache` |
| Styling | Plain CSS custom properties per `UI_STYLE_GUIDE.md` | Global stylesheet `app/globals.css`; fonts via Google Fonts `<link>` in root layout |
| State | React hooks + Firestore `onSnapshot` | No Redux/Zustand needed |
| Validation | **zod** | Validate all writes client-side and in any server routes |

### Environment variables
```
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
FIREBASE_ADMIN_PROJECT_ID=
FIREBASE_ADMIN_CLIENT_EMAIL=
FIREBASE_ADMIN_PRIVATE_KEY=        # multiline; replace \n when parsing
NEXT_PUBLIC_ACTIVE_EVENT_ID=summer-2026
```

---

## 4. Evaluation metrics (fixed constants — do not modify wording)

Scores are integers **1–5**. Tapping the currently-selected score deselects it (sets null). Partial evaluations are allowed: a category average uses only its scored skills; the composite is the mean of category averages that have at least one scored skill. Composite is `null` until at least one skill is scored; the Save button is disabled while composite is null.

Store these in `lib/metrics.ts` exactly as follows:

```ts
export const POSITION_CATEGORIES = [
  { name: "Footspeed", skills: ["Arm path", "Leg drive", "Stride", "Path efficiency"] },
  { name: "Arm Velo", skills: ["Overall strength", "Follow through", "Arm slot", "Leg drive"] },
  { name: "Hitting for Power", skills: ["Bat path", "Connection", "Load", "Body explosion", "Power ability"] },
  { name: "Hitting for Contact", skills: ["Adjustability", "Contact ability", "Hands", "Head position", "Pitch selection"] },
  { name: "Mental", skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"] },
  { name: "Defense", skills: ["Positioning", "Glovework", "Range", "Hands", "Footwork", "Arm strength"] },
] as const;

export const PITCHER_CATEGORIES = [
  { name: "Velocity", skills: ["Leg drive", "Core", "Connection"] },
  { name: "Movement", skills: ["Snap", "Overall movement", "Release point"] },
  { name: "Command", skills: ["Mechanical consistency", "Spot ability"] },
  { name: "Mental", skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"] },
] as const;
```

Composite math (mirror `computeScores` in the prototype):
- `categoryAvg = mean(scored skill values in that category)` — null if none scored.
- `composite = mean(non-null categoryAvgs)` — categories are equally weighted regardless of skill count.
- Display all averages to 2 decimal places; show `—` for null.

---

## 5. Seed data — teams attending

Seed exactly these 16 teams into Firestore under the active event via `scripts/seed.ts` (run once with firebase-admin):

```
Carolina Elite - Martens / Maddaluna
Southern Heat National 2k11
TN Mojo Griebe 29/30
Top Gun 14u - Cocuzza
EC Bullets Moore
SOX Fastpitch 14u National JB
Team Long Island Laird
NJ Batbusters Torres
Unity Johnston
Connecticut Charge 14u Gold
Carolina Elite Foster
TN Mojo 2029/2030 - Howard
Thunder National 14U Falciglia
Rise Up 2030
Polar Crush - Bilodeau
Oklahoma Athletics Premier 2030
```

---

## 6. Firestore data model

All data lives under one event document so future events are isolated.

```
events/{eventId}                          // eventId = NEXT_PUBLIC_ACTIVE_EVENT_ID
  name: string
  createdAt: timestamp

events/{eventId}/teams/{teamId}
  name: string
  nameLower: string                       // for case-insensitive client search
  playerCount: number                     // denormalized counter, incremented on player add

events/{eventId}/teams/{teamId}/players/{playerId}
  jerseyNumber: string | null
  name: string | null                     // AT LEAST ONE of jerseyNumber/name is non-empty (enforce in zod + security rules)
  playerType: "position" | "pitcher"
  createdBy: string                       // coach uid
  createdAt: timestamp
  mergedInto: string | null               // playerId if this record was merged away; null normally

events/{eventId}/evaluations/{evalId}     // top-level under event for easy collection queries
  teamId: string
  teamName: string                        // denormalized for display/export
  playerId: string
  playerNumber: string | null             // denormalized snapshot
  playerName: string | null
  playerType: "position" | "pitcher"
  coachId: string
  coachEmail: string
  scores: {                               // nested map, category -> skill -> 1..5
    "Footspeed": { "Arm path": 4, "Stride": 3 },
    ...
  }
  categoryAverages: { [category: string]: number }
  composite: number                       // computed client-side at submit; > 0
  notes: string                           // may be ""
  createdAt: timestamp

events/{eventId}/selections/{playerId}    // director's showcase-game picks
  selectedBy: string                      // director uid
  selectedAt: timestamp
```

Design decisions a smaller model should not second-guess:
- **Scores as a nested map**, not a subcollection — an evaluation is written once, atomically, and never partially updated.
- **Denormalize player/team names onto evaluations** so the director dashboard and CSV export never need N+1 reads, and so evaluations survive player merges with their display data intact.
- **Merging players** (§8.5) rewrites `playerId` on affected evaluations and sets `mergedInto` on the losing player doc; merged players are filtered out of roster queries (`where("mergedInto", "==", null)`).

### Required composite index
`events/{eventId}/evaluations` on (`playerId` ASC, `createdAt` DESC). Add any others the Firestore console error links prompt for during development.

---

## 7. Security rules (`firestore.rules`)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function isDirector() { return signedIn() && request.auth.token.role == "director"; }

    match /events/{eventId} {
      allow read: if signedIn();
      allow write: if false;                       // events created by admin script only

      match /teams/{teamId} {
        allow read: if signedIn();
        allow update: if signedIn()
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['playerCount']);
        allow create, delete: if false;            // seeded by script

        match /players/{playerId} {
          allow read: if signedIn();
          allow create: if signedIn()
            && (request.resource.data.jerseyNumber is string && request.resource.data.jerseyNumber.size() > 0
                || request.resource.data.name is string && request.resource.data.name.size() > 0)
            && request.resource.data.playerType in ['position','pitcher']
            && request.resource.data.createdBy == request.auth.uid
            && request.resource.data.mergedInto == null;
          allow update: if isDirector();           // merge tool only
          allow delete: if false;
        }
      }

      match /evaluations/{evalId} {
        allow read: if isDirector()
          || (signedIn() && resource.data.coachId == request.auth.uid);
        allow create: if signedIn()
          && request.resource.data.coachId == request.auth.uid
          && request.resource.data.composite is number
          && request.resource.data.composite > 0;
        allow update: if isDirector();             // merge tool repoints playerId only
        allow delete: if false;
      }

      match /selections/{playerId} {
        allow read, write: if isDirector();
      }
    }
  }
}
```

Note the read rule on evaluations: **coaches cannot see other coaches' evaluations** (keeps scouting opinions private); the director sees all. The director dashboard therefore runs its aggregate queries as a director-authenticated client.

---

## 8. Screens and functional requirements

Route structure (App Router):

```
app/
  layout.tsx            // fonts, globals.css, AuthProvider
  page.tsx              // redirects: signed out -> /signin, coach -> /teams, director -> /teams (with Director button)
  signin/page.tsx
  teams/page.tsx
  teams/[teamId]/page.tsx        // roster + add player
  score/[teamId]/[playerId]/page.tsx
  director/page.tsx
lib/
  firebase.ts firebaseAdmin.ts metrics.ts scoring.ts types.ts
components/
  AppBar.tsx ScoreButtons.tsx PlayerRow.tsx TeamRow.tsx StatCard.tsx Badge.tsx
scripts/
  seed.ts setDirector.ts
```

Every screen uses the AppBar, page background, and components exactly as built in `showcase-scout.jsx` and specified in `UI_STYLE_GUIDE.md`. Copy that CSS into `app/globals.css` and convert inline structures into the component files above.

### 8.1 Sign-in (`/signin`)
- Single card: email input + "Send sign-in link" (`btn-primary`, full width).
- Uses Firebase `sendSignInLinkToEmail` with `url` pointing back to `/signin`; on return, `signInWithEmailLink` completes (prompt for email if `localStorage` copy missing — this is the ONE permitted localStorage use, per Firebase's documented flow).
- Success state: status-note-success "Check your email for a sign-in link."
- After sign-in, redirect to `/teams`.

### 8.2 Team select (`/teams`)
- Page header "Select a team"; sub-line "Tap the team you're watching, then add players as you evaluate them."
- Search input filters the 16 teams client-side (case-insensitive substring).
- Team rows show a pill with player count when `playerCount > 0`.
- AppBar right slot: "Director" button (`btn-secondary btn-sm`) — **visible only when the user has the director claim**.
- Data: `onSnapshot` on the teams collection, ordered by `name`.

### 8.3 Roster / add player (`/teams/[teamId]`)
- "Add a player" card is the first element (rosters are never pre-loaded):
  - Number input (inputMode numeric, ~90px) + Name input (flex).
  - Hint: "Enter a jersey number or a name — at least one is required."
  - Type toggle: Position player / Pitcher (default Position).
  - "Add player & start scoring" (`btn-primary btn-block`) — disabled unless number OR name is non-empty after trim.
  - On submit: create player doc, increment team `playerCount`, navigate to the scoring screen for that player.
- "Players entered" card: live list (`onSnapshot`, `mergedInto == null`, ordered by `createdAt`). Row: mono `#num` (or `—`), name (or italic "Name unknown"), type badge (`badge-info` Position / `badge-danger` Pitcher), and a `badge-success` "N evals" count of **this coach's** evaluations for that player. Tapping a row opens the scoring screen (a fresh evaluation).
- Realtime requirement: players added by any coach appear for all coaches within seconds without refresh.

### 8.4 Scoring (`/score/[teamId]/[playerId]`)
- Header: player label (`#12 K. Brennan` / `#12` / name only) + type badge.
- Stat card: "Composite score", live 2-decimal value, `—` until first score.
- One card per category (from `POSITION_CATEGORIES` or `PITCHER_CATEGORIES` by `playerType`): header row with category name, live average, and mono `scored/total` count; then one skill row per skill with five score buttons (1–5, mono font; active = navy-800 fill, white text; tap active to clear).
- Notes card: textarea, label "Notes for the event director", placeholder "e.g. plus arm from the hole, projectable frame…".
- Sticky bottom "Save evaluation" (`btn-primary btn-block`), disabled until composite is non-null.
- On save: compute `categoryAverages` + `composite` client-side, write the evaluation doc, navigate back to roster, show status-note-success toast "Evaluation saved for {playerLabel}" for ~2.5s.
- **Offline behavior:** initialize Firestore with `persistentLocalCache`. Do NOT await server ack before navigating — Firestore queues the write; treat local write success as success. Add a small "Pending sync" `badge-warning` in the AppBar when there are unsynced writes (track via `waitForPendingWrites` or snapshot metadata `hasPendingWrites`).

### 8.5 Director dashboard (`/director`)
- Route-guarded: non-directors are redirected to `/teams`.
- Header "Showcase selection" + actions: "Export CSV" (`btn-primary btn-sm`).
- Sub-line: "{N} evaluations submitted · ranked by average composite across all coaches".
- Table (style-guide table classes): Rank (mono) · ☑ Select checkbox · Player · Team · Type badge · Evals count (mono) · Comp (mono, 2 decimals). Rows sorted by average composite desc.
- Rollup logic: subscribe to all evaluations for the event; group by `playerId`; `avgComposite = mean(composites)`; count evals. (16 teams × a weekend of evals is well under Firestore query limits; client-side aggregation is fine for v1.)
- **Select for showcase:** checkbox per row writes/deletes `selections/{playerId}`. A stat-card row above the table shows "Selected: N".
- **Merge duplicates:** a "Merge" `btn-secondary btn-sm` per row opens a modal (style-guide modal) listing other players on the same team; director picks the canonical player; a server route (`POST /api/merge`, firebase-admin, director-only via ID-token verification) batch-updates all evaluations from the losing playerId to the winning one, sets `mergedInto` on the losing player, and decrements `playerCount`.
- **CSV export:** `GET /api/export` (firebase-admin, director-only). One row per skill score: `Team, Number, Name, Type, Category, Skill, Score, Composite, Notes, CoachEmail, Timestamp`. Quote-escape all fields; respond with `Content-Disposition: attachment; filename="showcase-evaluations.csv"`.
- Empty state: "No evaluations yet. Coach scores will roll up here for showcase-game selection."

---

## 9. Admin scripts

- `scripts/seed.ts` — creates the event doc and the 16 team docs (with `nameLower`, `playerCount: 0`). Idempotent: skip teams that already exist by name.
- `scripts/setDirector.ts` — `ts-node scripts/setDirector.ts director@email.com` sets custom claim `{ role: "director" }` on that user (user must have signed in once first).
- Both use firebase-admin with the service-account env vars. Document usage in README.

---

## 10. Acceptance criteria (test before handoff back)

1. Signed-out visit to any route redirects to `/signin`; magic-link round trip signs the user in.
2. `/teams` lists exactly the 16 seeded teams; search "mojo" shows the two TN Mojo teams.
3. Add player with number only → succeeds. Name only → succeeds. Neither → button disabled. Both blank after trimming whitespace → disabled.
4. Adding a player on phone A appears on phone B (same team screen) without refresh.
5. Scoring: tapping 4 then 4 again clears it; category average and composite update live and match hand-math; Save is disabled at composite `—`.
6. Partial evaluation (one skill scored) saves successfully and appears in director rollup.
7. Pitcher scoring screen shows exactly Velocity, Movement, Command, Mental; position shows the six position categories.
8. Coach A cannot read Coach B's evaluations (verify via rules unit test or manual query).
9. Airplane-mode test: score a player offline, Save succeeds locally with pending badge, reconnect, evaluation appears in director dashboard.
10. Director dashboard ranks by average composite across multiple coaches' evals of the same player; non-director hitting `/director` is redirected.
11. Merge: after merging `#12` into `#12 K. Brennan`, the roster shows one player and the rollup shows combined eval count; CSV reflects the merged player.
12. CSV opens in Excel with correct columns, quoting, and one row per skill score.
13. Lighthouse mobile: no horizontal scroll at 375px; all tap targets ≥ 36px; visible keyboard focus on buttons/inputs.

---

## 11. Milestones

1. **Scaffold + styling** — Next.js app, globals.css from style guide, fonts, AppBar, static screens with mock data matching the prototype pixel-for-pixel.
2. **Firebase wiring** — auth (magic link), Firestore reads/writes, seed script, security rules deployed, offline persistence.
3. **Director features** — role claim, dashboard rollup, selections, merge API, CSV export.
4. **Hardening** — acceptance criteria pass, rules unit tests (`@firebase/rules-unit-testing`), deploy to Vercel with env vars, custom domain.

---

## 12. Out of scope / future (do not build now)

Multi-event admin UI; roster import from registration; 20–80 scale toggle; per-coach weighting; PDF report generation; push notifications; native apps.
