# PowerHouse — Member App

Expo (SDK 57) / React Native app for PowerHouse Gym members: membership status,
workout catalogue, guided sessions, gym check-in/out, and membership plans. Backed by Firebase
Auth + Firestore, with a small Express service for email OTP and AI requests.

## Get started

1. Install dependencies

   ```bash
   npm install
   cd backend && npm install && cd ..
   ```

2. Configure the backend

   ```bash
   cp backend/.env.example backend/.env
   ```

   Then fill it in. At minimum set `OTP_SECRET`. Without `SMTP_*` the server
   falls back to [Ethereal](https://ethereal.email), which **does not deliver
   mail** — verification codes only appear as a preview URL in the server
   console, which is fine for development and useless in production.

   Never put a secret in the app-level `.env`: anything prefixed
   `EXPO_PUBLIC_` is inlined into the shipped JS bundle and readable by every
   user who installs the app.

3. Start the backend, then the app

   ```bash
   npm run backend   # http://localhost:3001
   npm start
   ```

The app discovers the backend automatically — on device it reuses the LAN
address Expo is already serving from. Set `EXPO_PUBLIC_API_URL` to point at a
deployed backend instead.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/app/` | Screens; file-based routing via expo-router |
| `src/components/` | Shared UI (themed text/view, tabs, onboarding) |
| `src/services/` | Firebase config, Firestore access, backend HTTP client |
| `src/store/` | Zustand user/auth store |
| `src/constants/theme.ts` | Colour, spacing, and typography tokens |
| `backend/` | Express OTP + AI proxy service |
| `firestore.rules` | Firestore security rules — deploy these, they are load-bearing |
| `scripts/seed-firestore.mjs` | One-off workout catalogue seeding (staff credentials required) |

## Firestore

Security rules live in `firestore.rules` and are what actually protect member
data — the Firebase `apiKey` in `src/services/firebaseConfig.ts` is public by
design and protects nothing. Deploy them with:

```bash
firebase deploy --only firestore:rules
```

The rules make `workouts` read-only for members, keep each member's check-ins
and workout logs private and append-only (check-out being the one permitted
edit), and let a member raise a membership request without being able to grant
themselves a plan.

### Data model notes

**Check-ins.** One `checkins` document per member per day, id `<uid>__<YYYY-MM-DD>`.
`checkOutAt` and `durationMinutes` are written when the member checks out; a
record without `checkOutAt` means they are currently in the gym.

**Membership.** Plans live in `src/constants/membership.ts` - change a price
there and every screen follows. Members cannot edit `membershipPlan` or
`membershipExpiry` on their own profile (the rules block it, since that is what
the gym bills against). Choosing a plan writes a `membershipRequests` document
for staff to approve and take payment against.

**Class booking was removed.** The `classes` and `bookings` collections are no
longer read or written by this app. Drop them once the admin app no longer needs
them.

### Seeding

Seeding does not run from the app. Run it once against an account holding the
`admin` custom claim:

```bash
SEED_EMAIL=staff@yourgym.com SEED_PASSWORD=... npm run seed
```

## Theming

The app ships a **single light palette** in `src/constants/theme.ts`. There is
no dark variant — `app.json` pins `userInterfaceStyle` to `light` and
`hooks/use-theme.ts` documents what to do if a dark palette is ever added.

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # unit tests: app + backend
npm run test:rules  # security rules, against the Firestore emulator
npm run test:all    # everything
```

`npm test` runs two Jest projects: the Expo app (pure logic - pricing, streaks,
exercise shapes, avatar limits) and the Express backend (OTP crypto, rate
limits, CORS, verification tokens) via supertest.

`npm run test:rules` boots the Firestore emulator through
`firebase emulators:exec`, so it needs Java but **no Firebase login**. It
asserts both directions of every rule: what a member may do, and what they must
not - including that a member cannot grant themselves a plan, rewrite
attendance, or edit another member's data.

## Deploying Firestore rules and indexes

`firestore.rules` and `firestore.indexes.json` are load-bearing and are **not
deployed automatically**. Until they are, the database is open and the
check-in/history queries fall back to client-side sorting.

```bash
npx firebase login          # one-off, interactive
npm run deploy:firestore    # rules + indexes together
```

## Learn more

- [Expo documentation](https://docs.expo.dev/versions/v57.0.0/)
- [expo-router file-based routing](https://docs.expo.dev/router/introduction)
