# Turf Booking + Coaching: architecture plan

**Status:** the booking core is built; this document is the original plan. Read "What was built" first.
**Spans:** `PowerHouse-UserApp` (member app + rules + new `functions/`), `admin/` (staff console).
**Venue:** Power House Sports Zone, Chettipalayam, Coimbatore (football, cricket, kids coaching).

---

## What was built (and where it differs from the plan below)

Built and tested: the shared booking engine, the member booking flow (slots,
multi-slot and custom times, holds, confirmation, cancellation), turf
management in the admin app (dashboard, calendar, bookings, manual bookings,
blocks, settings, hours, special dates, pricing, offers, audit log), and
security rules with an emulator test suite. See `docs/turf-booking-contract.md`
for the data model actually used.

The main difference from the plan: **there is no Cloud Functions layer yet.**
The plan below puts bookings behind callable functions. That needs the Blaze
plan, so the build instead makes the database enforce the invariants directly:

- one ledger document per day (`turfDays/{date}`) instead of `turfSlotLocks` +
  `turfAvailability`;
- the booking and its ledger cells written in one client transaction, checked
  by `firestore.rules` (no double booking, ownership, opening hours, limits,
  holds, cancellation policy);
- the same pure engine (`src/turf-engine`) in both apps.

What that leaves for a later Functions layer, because rules cannot do it:
recalculating a price from the price list on the server (today the rules check
the arithmetic and the admin app flags a booking whose amount differs from the
price list), online payment and refunds, rate-limiting repeated holds, booking
reminders and push. Sections B, D and H describe that target.

---

## A. Current architecture (what exists today)

| Area | Today | Evidence |
|---|---|---|
| Database | Firebase Firestore, project `powerhouse-project-c4714`. Both apps read and write it directly with the JS SDK v12. | `.firebaserc`, `src/services/firebaseConfig.ts`, `admin/src/data/firebase.ts` |
| Auth | Firebase Auth email/password (+ OTP email check via backend). Staff = custom claim `admin: true`, granted by `admin/scripts/grant-admin.mjs`. | `firestore.rules:12` (`isStaff()`), `admin/src/data/auth.ts` |
| Security | `firestore.rules` (12 collections, 46 emulator tests) and `storage.rules` (staff image uploads, 5 MB, `image/*`). | `firestore.rules`, `firestore.rules.test.js` |
| Admin system | `admin/`: Expo app (web-first), one `Repo` data API (Firestore, or in-memory for demo), kit components, list + keyed-form editors, sidebar `NAV`. | `admin/src/data/repo.ts`, `admin/src/ui/kit.tsx`, `admin/src/ui/shell.tsx:23` |
| Dynamic content | Member app `contentStore` subscribes to programs, exercises, plans, announcements and `config/app`, with **built-in fallbacks** from JSON. | `src/store/contentStore.ts`, `src/services/content.ts` |
| Server code | `backend/server.js`: Express, 4 endpoints (`/health`, OTP send/verify, `/ai/chat`), IP rate limiting, CORS. **No firebase-admin, no token verification, not deployed anywhere.** | `backend/server.js:210-329` |
| Cloud Functions | **None** (no `functions/`, nothing in `firebase.json`). | |
| Payments | **None real.** `profile/payment.tsx` shows sample cards and "coming soon"; gym plans are requested in-app and approved by staff (paid at the desk). | `src/app/profile/payment.tsx:24-33` |
| Notifications | `expo-notifications`: local weekly workout reminders, tap routing, Expo push token registration. **No server sender; tokens are not stored or used.** | `src/services/push.ts:87-258` |
| Navigation | `NativeTabs` (Home, Workouts, Profile) under `(tabs)`, root Stack for pushed screens. Scheme `powerhouseuserapp`. No `eas.json`. | `src/components/app-tabs.tsx`, `app.json:8` |
| Profile | `UserProfile` already has `phone?`, edited in Personal info. Onboarding is gym-oriented. | `src/services/firestore.ts:37` |
| Sibling projects | `PowerHouse-Backend` (Spring, JWT; Member, Plan, Payment, Attendance) and `PowerHouse-FitnessStudio` (old staff app on REST), owned by SANJAY-SPK, separate from Firebase. | `docs/membership-integration.md` |

**Reusable as is:** in admin, the Repo, hooks, kit, dialogs, ImageField, and theme/`themed()`. In the member app, the UI kit (`Screen`, `Card`, `Chip`, `Badge`, `EmptyState`, `Skeleton`), theme tokens, demo and emulator modes, and the "member creates request, staff decides" rule pattern. Also `formatInr`, `dayKey`, `addMonths`, `slugify` and `whatsappLink` from `admin/src/shared/format.ts`.

**The gap the spec exposes:** everything is client-to-Firestore. The spec's non-negotiables need a trusted server: server-side price, coupon validation, no double booking, payment creation and verification, scheduled reminders. Security rules cannot compute a price from pricing rules, keep coupon codes secret while validating them, or call a payment gateway.

---

## B. Proposed turf architecture

```
                 +----------- Firestore (single source of truth) -----------+
 ADMIN APP ------|  CMS collections (staff write, members read)             |
 (CMS + ops)     |  Operational collections (server write only)             |
      |          +-------^-------------------------------^------------------+
      | callable         | Admin SDK (transactions)      | realtime listeners
      v                  |                               |
 CLOUD FUNCTIONS (2nd gen, asia-south1) <---- callable -- MEMBER APP
   quote, hold, pay, verify, cancel, block                 (renders, never computes)
   webhook (Razorpay), schedulers (holds, reminders, push)
```

Three rules:
1. **CMS content is written by staff straight to Firestore and read live by members.** That covers profile, sections, banners, sports, facilities, gallery, FAQs, offers display, coaching programs, hours and pricing rules. Staff write through the existing `Repo`, guarded by `isStaff()`. Members read with realtime listeners, so an admin save shows up in the app within seconds with no cache to invalidate.
2. **Money and availability are written only by Cloud Functions.** That covers bookings, slot locks, payments, coupon redemptions, enrolments and fees, all written with the Admin SDK inside transactions. Rules deny all client writes to them.
3. **The member app holds no business data.** Unlike the gym `contentStore`, the turf store has **no built-in fallbacks**: no data means the section is hidden or an empty state is shown.

**Why Cloud Functions rather than extending `backend/`:**
- Same project and same auth: callables receive the verified uid and `admin` claim for free.
- Firestore triggers and schedulers are built in, and there is nothing extra to host.
- It runs in the Firebase emulator alongside the ones already in use.

The Express backend is not deployed anywhere and has no Firebase identity. Extending it would mean hosting it, putting a service-account key on a server, and writing our own token verification. It keeps its current jobs (OTP, AI).

**Cost note:** deploying Functions needs the **Blaze (pay-as-you-go) plan**, so a billing account is required. At this scale (a few thousand calls a day) usage should stay within the free allowance. Everything can be built and tested on the local emulators first.

**Sibling Spring projects** stay independent. Integrating them would add a second source of truth. The turf module lives entirely in Firebase, like the current admin app.

---

## C. Database schema (Firestore)

Naming and conventions:
- `turf*` collections for the venue, `coaching*` for coaching.
- Every staff-ordered list has `order: number` and `active: boolean`.
- Money in **whole rupees** (integers).
- Times as `"HH:mm"` in venue time (Asia/Kolkata); dates as `"YYYY-MM-DD"`.

### Configuration documents: `turfConfig/{doc}` (members read, staff write)

| Doc | Layer | Fields |
|---|---|---|
| `profile` | Business | `name, subtitle, description, logoUrl, coverUrl, phone, whatsapp, email, address, mapsUrl, lat, lng, supportHours, rules[]` |
| `ui` | UI | `features {turf, booking, coaching, offers, reviews, gallery, faq}`, `sections[] {id, type, enabled, order, title, subtitle, ctaLabel, ctaAction}`, `labels {tabTitle, bookCta, ...}` |
| `booking` | Booking | `slotMinutes, minSlots, maxSlots, bufferMinutes, advanceDays, sameDay, cutoffMinutes, holdMinutes, maxActivePerUser, instructions` |
| `hours` | Booking | `week {mon: {open, from, to}, ..., sun}` |
| `policies` | Business | `cancellationTiers[] {hoursBefore, refundPercent}`, `terms, cancellationText` |
| `payments` | Payment | `methods {online, payAtVenue}`, `advancePercent, taxPercent, currency` |

**Section types.** `ui.sections[].type` is one of a fixed set the app knows how to draw: `banners, bookCta, sports, offers, coaching, facilities, gallery, reviews, faq, contact, text`.
- Adding a new *kind* of section needs code.
- Adding, hiding, renaming, reordering or re-texting a section does not.

**CTA actions.** `ctaAction` is `{kind: 'book' | 'offers' | 'coaching' | 'sport' | 'screen' | 'url', target?}`.

### CMS collections (members read active items, staff write)

| Collection | Fields |
|---|---|
| `turfSports` | `name, icon, imageUrl, description, order, active` |
| `turfAreas` | `name, sportIds[], imageUrls[], description, capacity, active, resourceIds[]`; optional overrides `slotMinutes, hours, maxSlots` |
| `turfPricingRules` | `name, areaId?, sportId?, days[] (0-6), dates[]?, from, to, pricePerSlot, priority, active` |
| `turfOffers` | `name, description, imageUrl, type ('percent' or 'flat'), value, maxDiscount, minAmount, sportIds[], days[], from?, to?, startDate, endDate, usageLimit, usedCount, firstBookingOnly, active` |
| `turfFacilities` | `name, icon, description, order, active` |
| `turfGallery` | `imageUrl, caption, isCover, order, active` |
| `turfBanners` | `title, subtitle, imageUrl, mobileImageUrl?, ctaLabel, ctaAction, startDate, endDate, priority, active` |
| `turfFaqs` | `question, answer, order, active` |
| `turfClosures` | `date, reason, allDay, from?, to?, areaIds[]?` |
| `coachingPrograms` | `name, sportIds[], coachId, description, ageGroup, level, sessionsPerWeek, sessionMinutes, monthlyFee, maxStudents, days[], from, to, startDate, endDate, imageUrl, active, enrolledCount` |
| `coaches` | `name, photoUrl, bio, sports[]`; the coach's phone is staff-only, kept in `coachesPrivate` |

### Staff-only collections (members cannot list or read)

| Collection | Contents and why |
|---|---|
| `turfCoupons` | `code` (doc id, upper-case), `type, value, maxDiscount, minAmount, sportIds[], days[], from?, to?, startDate, endDate, usageLimit, perUserLimit, usedCount, active`. Members never read it; the server validates codes. |
| `turfBlocks` | `areaId, date, from, to, reason ('maintenance', 'private', 'event', 'cleaning', 'weather', 'other'), note, createdBy`. Written through a callable so locks stay consistent. |
| `turfCustomers` | Walk-in or phone customers without an app account: `name, phone, notes`. |

### Operational collections (server writes only)

| Collection | Doc id and fields | Read access |
|---|---|---|
| `turfBookings` | `bookingCode` (short, human-readable), `userId?, customerId?, name, phone, areaId, sportId, date, from, to, slots, source` ('app', 'phone', 'whatsapp', 'walkin'), `status` ('held', 'confirmed', 'cancelled', 'completed', 'no_show', 'expired'), `holdExpiresAt`, `pricing {base, lines[], offerId?, couponCode?, discount, tax, total, paidNow, dueAtVenue}`, `paymentStatus` ('pending', 'paid', 'partial', 'refunded', 'venue'), `refund {...}, checkedInAt, createdBy, createdAt` | owner + staff |
| `turfSlotLocks` | `{resourceId}_{date}_{HHmm}`: `bookingId` or `blockId`, `expiresAt?`. One doc per slot unit; existence = taken. | nobody (server only) |
| `turfAvailability` | `{areaId}_{date}`: `taken {"18:00": "booked" or "held" or "blocked"}`. **No names or phones.** Maintained by the server in the same transaction. | all signed-in (drives the live grid) |
| `turfPayments` | `bookingId` or `feeId`, `provider, orderId, paymentId, amount, status`, raw events | staff |
| `couponRedemptions` | `{code}_{userId}`: `count, bookingIds[]` | server |
| `coachingEnrolments` | `programId, userId, studentName, age, guardianName, phone, status` ('pending', 'approved', 'rejected', 'left'), `startDate, createdAt` | owner + staff; member creates `pending` only, like `membershipRequests` |
| `coachingAttendance` | `{programId}_{date}`: `marks {enrolmentId: 'present' or 'absent' or 'cancelled'}` | staff (members see a summary) |
| `coachingFees` | `enrolmentId, month ('YYYY-MM'), amount, status ('due', 'paid', 'waived'), paidAt, method` | owner + staff |
| `turfReviews` | `userId, rating, text, status ('pending', 'approved', 'hidden'), reply, createdAt` | approved ones to all; member creates own |
| `notifications` | `title, body, imageUrl?, audience ('all', 'turf', 'coaching', 'users'), userIds[]?, sendAt, status, sentCount` | staff |
| `userInbox/{uid}/items` | Per-user copy for the in-app inbox | owner |
| `pushTokens/{uid}` | `tokens[]` | owner writes, server reads |

### Double-booking guarantee

Every booking or block creates one `turfSlotLocks` doc per slot unit, plus buffer units, for each physical resource it occupies. All of them are written in one Admin-SDK transaction that first reads those lock docs.
- Firestore server transactions are serialisable, so of two racing requests exactly one commits. The other sees the locks and gets "slot just taken".
- `resourceIds` lets two areas share ground. For example, "Full pitch" is `[half-a, half-b]`, so booking the full pitch locks both halves.

---

## D. API architecture

### Member reads (Firestore listeners, no API needed)

`turfConfig/*`, `turfSports`, `turfAreas`, `turfFacilities`, `turfGallery`, `turfBanners` (active and inside the date window), `turfOffers` (active, display only), `turfFaqs`, `coachingPrograms`, `coaches`, `turfReviews` (approved), `turfAvailability/{area}_{date}`, own `turfBookings`, own `coachingEnrolments` and `coachingFees`, own inbox.

### Callable functions (verified uid; staff functions also check the `admin` claim)

| Function | Who | Does |
|---|---|---|
| `turf.getSlots({areaId, date})` | member | Builds the day's slots from hours, closures, slot rules and cutoff, marks taken units, and attaches the **server price** per slot. |
| `turf.quote({areaId, date, from, slots, couponCode?})` | member | Full price breakdown: base, pricing rule, best automatic offer, coupon, tax, total, and the advance due now. Validates the coupon without revealing others. |
| `turf.hold({...same})` | member | Re-quotes, then in one transaction creates the locks, the availability entry and a `held` booking with `holdExpiresAt` (from `booking.holdMinutes`). Creates the gateway order for the amount due now and returns `{bookingId, checkoutUrl}`. |
| `turf.confirmPayment({bookingId, paymentId, orderId, signature})` | member | Verifies the gateway signature and marks the booking `confirmed` and `paid`. The webhook does the same independently. |
| `turf.payAtVenue({...})` | member | Only if `payments.methods.payAtVenue` is on: books as `confirmed` with `paymentStatus: 'venue'`. |
| `turf.cancel({bookingId})` | member | Applies `policies.cancellationTiers` to compute the refund, releases the locks and issues the refund. |
| `admin.createBooking({...customer, areaId, date, from, slots, price?, method})` | staff | Manual booking (phone, WhatsApp, walk-in). Staff may override the price; the override is recorded. |
| `admin.updateBooking`, `admin.cancelBooking`, `admin.setBookingStatus` | staff | Move a booking (re-locks atomically), cancel with or without refund, check in, mark no-show. |
| `admin.blockSlots({areaId, date, from, to, reason})`, `admin.unblock` | staff | Same lock mechanism as bookings, so a block can never overlap a booking. |
| `coaching.register({programId, student...})` | member | Creates a `pending` enrolment if capacity allows. |
| `admin.decideEnrolment`, `admin.markAttendance`, `admin.recordFee` | staff | Approve or reject (capacity checked in a transaction), mark attendance, record cash fees. |
| `coaching.payFee({feeId})` | member | Gateway order for a monthly fee. |
| `admin.sendNotification({...})` | staff | Sends now or schedules. |

### HTTP and scheduled functions

- `payments.webhook` (HTTP): the Razorpay webhook. Signature-checked and idempotent by event id. It is the source of truth for "paid" and "refunded".
- `payments.checkout` (HTTP): a small hosted checkout page opened from the app.
- `schedule.releaseHolds` (every 5 min): expires unpaid holds and frees their locks. Expired holds are also treated as free inside `hold`, so timing is never critical.
- `schedule.reminders` (every 15 min): booking reminders, coaching session and fee reminders, scheduled notifications.
- Triggers: a booking or enrolment change creates an inbox item and a push.

### Admin CMS operations

CREATE, UPDATE, DELETE, ENABLE/DISABLE (`active`) and REORDER (batch-update `order`) go through the existing `Repo` (`set`, `update`, `remove`, `setMany`). Rules enforce staff-only. No new API layer is needed for content.

---

## E. Admin CMS architecture

**Navigation.** A new **Turf** group in the sidebar: the `NAV` in `admin/src/ui/shell.tsx` gets two groups, *Gym* and *Turf*. On phones, a Turf tile on the dashboard grid opens a Turf menu.

| Screen | Built as |
|---|---|
| Turf dashboard | Custom. Shows today's bookings, revenue, free vs booked slots, cancellations, active offers, programs, students and pending payments. Quick actions: + Booking, Block slot, Offer, Program, Pricing. |
| Calendar | Custom, three views. **Day:** areas × slots grid, coloured by available, booked, held or blocked. **Week:** days × slots. **Month:** occupancy per day. Tapping a cell lets staff create a booking, block it, open the booking, check in or mark no-show. |
| Bookings | Custom list with Today, Tomorrow, Week, Month and custom-date filters. Search by code, name, phone or sport. |
| Homepage builder | Custom. Section list with on/off toggles, editable title, subtitle and CTA, and reordering (up/down arrows on every platform; drag handle later where supported). Live preview pane on web. |
| Profile & contact, Booking rules, Payments, Policies (cancellation tiers), Business hours (7-day editor) | Config-doc forms, one form per `turfConfig` doc. |
| Sports, Areas, Facilities, Gallery, Banners, FAQs, Offers, Coupons, Closures, Coaches | **One generic CRUD module** on top of the existing kit, driven by field descriptors (`text, number, money, image, images, icon, select, multiselect, days, time, date, toggle`). Each gets a list with order and active controls plus a keyed form. Avoids about ten copy-pasted editors. |
| Pricing | Custom. Per area, a weekday × time-band table plus special-date rules. Shows the resulting price for any slot. |
| Coaching | Programs (generic CRUD + roster), Registrations (approve or reject), Students (guardian, phone, age, fees, attendance), Attendance (date × students; Present, Absent, Cancelled). |
| Customers | App users with bookings plus walk-in customers, with booking history. |
| Reviews | Approve, hide, reply. |
| Notifications | Compose, choose audience, schedule, history. |
| Reports | Revenue by day, sport and area; occupancy by hour; offer and coupon usage; coaching fees collected vs due. CSV export on web. |

**New kit pieces:** `TimeField`, `DateField`, `DaysPicker`, `MoneyField`, `ReorderList`, `Tabs`, `SearchField`, `MultiImageField`, `SlotGrid`.

**Demo mode:** the memory repo gets turf seed data. Callables get a demo implementation that runs the same booking engine (shared pure code, see H).

---

## F. Member app screen architecture

| Route | Purpose |
|---|---|
| `(tabs)/turf` | New tab. Title from `ui.labels.tabTitle`; hidden when `ui.features.turf` is off. Renders `ui.sections` in order through a section registry; each section hides itself when it has no data. |
| `turf/book` | Sport, then area (if more than one), then a date strip (limited by `advanceDays`, closures greyed out), then a live slot grid with prices, duration and a summary. |
| `turf/checkout` | Server quote with offers applied automatically, coupon field, pay online or at venue, policy text. Paying opens the hosted checkout in the in-app browser and returns via `powerhouseuserapp://turf/booking/{id}`. |
| `turf/booking/[id]` | Confirmation, a code or QR for the desk, add to calendar, directions, WhatsApp, and cancel (showing the refund the policy gives right now). |
| `turf/bookings` | Upcoming and past bookings. |
| `turf/offers`, `turf/gallery`, `turf/faq`, `turf/info` (contact, hours, map, policies, facilities) | Content pages, all from Firestore. |
| `coaching/index`, `coaching/[id]`, `coaching/register`, `coaching/my` | Programs, register a child, enrolment status, fees due and payment, attendance summary. |
| `inbox` | In-app notifications. |

- A new `turfStore` (zustand) with the same lifecycle as `contentStore` but **no fallbacks**; it starts only when signed in.
- Icons from the database are `MaterialCommunityIcons` names, with a safe default when a name is unknown.
- Turf-only customers: onboarding gets a first choice of "Gym", "Turf & coaching" or "Both". Turf users skip the fitness questions but must give a phone number, which bookings need.
- Existing gym screens and tabs are untouched; the Turf tab is additive.

---

## G. Dynamic data flow

```
Staff edits price 800 -> 850 in Admin (Pricing)
  -> Repo.update(turfPricingRules/x)          Firestore rules: isStaff()
  -> Firestore
  -> member app turfStore listener fires       (no cache to invalidate)
  -> slot grid re-renders 850
  -> user taps Book -> turf.quote recomputes 850 on the server from the same rule
```

Anything a member sees is a hint. Every booking re-reads the rules and availability inside the server transaction, so a stale screen can never produce a wrong charge or a double booking. If the price changes between viewing and paying, the quote shows the new amount before payment.

---

## H. Booking engine

- **Shared pure module `turf-engine`** (TypeScript, no Firebase imports). It contains:
  - `buildDaySlots(config, hours, closures, area, date, now)`
  - `priceSlot(rules, area, sport, date, time)`
  - `applyOffers(offers, ctx)` and `applyCoupon(coupon, redemptions, ctx)`
  - `refundFor(policy, booking, now)`
  - `lockKeys(area, date, from, slots, buffer)`

  Functions use it as the authority, the admin demo mode uses it, and the member app uses it only for previews. It is fully unit-tested.
- **Slot model:**
  - The day is cut into `slotMinutes` units from opening to closing, with a per-area override possible.
  - A booking takes `minSlots` to `maxSlots` consecutive units; `bufferMinutes` adds locked units after it.
  - Unavailable: past units, units inside `cutoffMinutes`, days beyond `advanceDays`, and closures.
- **Price order:**
  1. Base slot price from the highest-priority matching pricing rule (special date beats weekday + time band, which beats the default), times the number of slots.
  2. The best single automatic offer.
  3. A coupon, stackable with the offer only if the offer allows it.
  4. Tax, giving the total.
  5. The advance due now (`advancePercent`).
- **Holds:** a `held` booking plus locks with `expiresAt` (default 10 min). Payment inside the window confirms it. If the payment webhook arrives after expiry, the booking is re-confirmed if the slot is still free, or refunded automatically if it is gone.
- **Limits:** `maxActivePerUser` caps concurrent upcoming bookings. Per-user coupon limits are enforced via `couponRedemptions` in the same transaction.
- **Timezone:** all slot maths runs in Asia/Kolkata on the server, whatever the device time zone.

## I. Coaching architecture

1. A program is published from the CMS.
2. A member registers a student; the enrolment is `pending` and capacity is checked.
3. Staff approve. A transaction increments `enrolledCount` and refuses when the program is full.
4. `coachingFees` docs are created on approval, and on the 1st of each month by the scheduler.
5. The member pays online, or staff record cash. Reminders go out before the due date.
6. Staff mark attendance per session date.
7. The member sees fee status and attendance %.

Changing `monthlyFee` affects fees generated from then on; already-issued fees keep their amount.

## J. Implementation phases

| # | Phase | Deliverable you can check |
|---|---|---|
| 1 | Foundation | `functions/` (TypeScript, emulator), `turf-engine` + tests, rules and rules tests for all new collections, shared types in both apps, and turf seed data for the emulator taken from the flyer (name, phone, address, 2 sports, coaching program at 3,500 a month, 3 sessions a week). |
| 2 | Admin turf configuration | Turf nav group, generic CRUD, config-doc forms (profile, booking rules, hours, policies, payments, features). |
| 3 | Dynamic turf home | Turf tab, `turfStore`, section registry, banners, homepage builder in admin. |
| 4 | Sports, facilities, gallery | CMS screens, member sections, gallery viewer. |
| 5 | Slot engine | `getSlots`, closures, availability docs, live grid. |
| 6 | Pricing | Pricing rule editor; server pricing in the grid and quote. |
| 7 | Booking | Hold-then-confirm flow with pay-at-venue first, my bookings, cancel with policy. |
| 8 | Payment | Razorpay (test mode) orders, hosted checkout, signature verification, webhook, refunds. |
| 9 | Admin calendar | Day, week and month views. |
| 10 | Manual booking + blocking | Walk-in and phone bookings, blocks, check-in, no-show. |
| 11 | Offers + coupons | Editors, automatic offers, coupon field, redemption limits. |
| 12 | Coaching | Programs, coaches, registration, approval, students, attendance, fees. |
| 13 | Notifications | Inbox, push (development build), automated and scheduled notifications. |
| 14 | Reports | Dashboard, revenue, occupancy, coaching, CSV. |
| 15 | Hardening | Concurrency tests (parallel holds on the emulator), rules tests, App Check, deploy runbook, owner guide. |

Each phase ends with typecheck, lint, tests and an end-to-end run on the emulators (member app + admin app + functions), as was done for the gym admin integration.

---

## Decisions needed before Phase 1

1. **Blaze plan.** Cloud Functions need it. The free allowance covers this scale, but a billing account is required. Without Blaze the only option is to host `backend/` somewhere and add firebase-admin to it. That works, but means more to run and secure.
2. **Payment gateway.** Recommended: Razorpay. The owner must complete KYC; test mode works immediately. Until then, "pay at venue" bookings work end to end.
3. **Online payment amount.** Either the full amount, or an advance (`advancePercent`, for example 30%) with the rest paid at the venue.
4. **Same app.** The plan assumes the Turf tab lives in the existing member app. A separate turf-only app would reuse everything above but needs its own store listing.

## Known platform limits

- **Remote push in Expo Go:** not supported on Android in recent SDKs, so push needs a development build (EAS). The in-app inbox and on-device booking reminders work in Expo Go.
- **Online payment in Expo Go:** works through the hosted checkout page in the in-app browser, with no native Razorpay module. The native SDK would need a development build.
- **Storage:** image uploads need Cloud Storage enabled, which on new projects also requires Blaze.
- **To re-check against the SDK 57 docs before coding:**
  - whether `NativeTabs` triggers can be hidden at runtime
  - the `expo-web-browser` return URLs in Expo Go
  - the exact Expo Go push limitation
