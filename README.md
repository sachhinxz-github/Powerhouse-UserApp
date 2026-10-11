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

## Sports Zone: turf booking and coaching

The Sports tab is the turf side of the business (Power House Sports Zone). It
appears once staff publish a turf profile in the admin app, and everything on
it comes from Firestore: there is no built-in turf content in this app.

What a member can do:

- See the turf home screen staff arranged: banners, sports, offers, coaching,
  facilities, gallery, hours, FAQs, contact.
- **Book a slot** (`/turf/book`): pick a day, then either tap one or more
  consecutive fixed slots or switch to a custom start time and length. Prices
  and automatic offers come from the staff's price list. Slots show live as
  Available, Already booked, Being booked (held), Unavailable (blocked) or past.
- **Check out** (`/turf/checkout`): the time is held for a few minutes with a
  countdown; confirming books it (payment is at the venue).
- **My bookings** (`/turf/bookings`, `/turf/booking/[id]`): booking ID, status,
  amount, and cancellation under the staff's policy.
- Register a child for a coaching program.

### How booking stays correct

- `src/turf-engine/` is the single implementation of opening hours, slot
  generation, overlap, pricing, offers, refunds and booking status. It is pure
  TypeScript and is copied verbatim into the admin app
  (`npm run sync:engine`; `node scripts/sync-turf-engine.mjs --check` verifies
  the copies match). **Edit the engine here only.**
- Availability is a ledger: `turfDays/{date}` maps taken half-hour cells to the
  booking that holds them. A booking and its cells are always written in one
  transaction (`src/services/turf-booking.ts`).
- `firestore.rules` re-checks every member write on the server: a cell that is
  booked, blocked or under a live hold can never be taken again, a booking must
  own exactly its cells, and the staff's settings (open or closed, opening
  hours, special dates, minimum and maximum length, booking window, hold
  length, cancellation cut-off and refund tiers) are enforced. Two people
  booking the same time can never both succeed.
- `docs/turf-booking-contract.md` describes the data model and the rules
  design; `docs/turf-architecture.md` is the wider plan.

Not built yet: online payment (bookings are pay-at-venue, refunds are worked
out and recorded but not paid out), server-side price recalculation (the rules
check that a price adds up, the admin app checks it against the price list),
push notifications for bookings, and coaching attendance and fees.

## Running together with the admin app (local connected mode)

The staff console lives in `../admin`. Both apps share one Firebase project, so
everything staff do there (approve a plan, verify a check-in, post an
announcement, edit workouts, programs, the exercise library, prices, the
workout of the day) appears here live, and everything members do here shows up
there.

To try that end to end **without deploying anything**, run both apps against
the Firebase emulators on your PC (Java required, no Firebase login):

```bash
npm run emulators            # terminal 1, in this folder (keep it running)
npm run seed:local           # terminal 2: staff + member accounts, catalogue
npm run start:local          # terminal 2: this app, against the emulators
cd ../admin && npm run start:local -- --port 8082   # terminal 3: the admin app
```

Sign in with `member@powerhouse.local / member123` here and
`staff@powerhouse.local / staff123` in the admin app. Phones on the same Wi-Fi
work too: the apps find the emulators at the PC's address automatically.
Emulator UI: http://localhost:4000. `npm run seed:local -- --reset` starts over.

### OneDrive note

If the project sits in OneDrive, synced files become cloud placeholders that
Metro used to crash on ("Failed to construct transformer ... readlink").
`metro.config.js` works around it; keep that file in both apps.

## Theming

Light and dark palettes live in `src/constants/theme.ts`. `Colors` is a set of
live tokens (each read returns the active palette's value) and module-level
style sheets are wrapped in `themed(() => StyleSheet.create(...))` so they
rebuild when the scheme changes. Members choose **System / Light / Dark** in
Settings (saved per device); the root layout remounts on a switch.

Token roles matter more than literal colours: `primary` is the strongest ink
(light in dark mode), `textOnDark` is text on a `primary` fill, and `onBrand`
is text on purple, photos or fixed dark cards (white in both modes).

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
