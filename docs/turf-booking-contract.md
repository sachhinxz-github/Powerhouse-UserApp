# Turf booking: how it works

The design of the Turf Availability & Booking system across the member app
(`PowerHouse-UserApp`) and the staff app (`admin`): data model, engine, building
blocks and security rules. Read this, then `src/turf-engine/types.ts` and
`src/turf-engine/engine.ts`, before changing booking code.

## 1. The design in one page

- **Stack:** Expo SDK 57 apps talking to Firebase (Auth, Firestore). There is no
  custom server and no payment gateway. The database and its security rules are
  the backend: every write is re-checked on Google's servers by `firestore.rules`.
- **One engine, three users.** `src/turf-engine` (pure TypeScript, no React, no
  Firebase, no device time zone) decides opening hours, slot generation,
  overlap, pricing, offers, refunds. The member app uses it to display, the
  admin app (copy at `admin/src/shared/turf-engine`, import as
  `@/shared/turf-engine`) uses it to display and to book, and the rules enforce
  the same invariants server-side. **Never re-implement engine logic in a
  screen; call the engine.** If the engine lacks something, add it to the
  engine (see ownership).
- **Availability = date + half-hour cells.** `turfDays/{date}` holds a map of
  taken cells keyed `"HHmm"` (`"0930"`). A booking of 9:30-11:00 owns cells
  `0930, 1000, 1030`. Two ranges overlap exactly when they share a cell, so
  fixed slots and custom ranges go through one conflict check. A cell is
  `{ b: bookingId, u: ownerUid, s: 'held' | 'booked' | 'blocked', x?: holdExpiryMs }`.
  A held cell stops counting once `x` is in the past (no server sweep needed).
- **Bookings** live in `turfBookings/{code}` (code = document id, `TRF` + 8
  digits). A booking and its ledger cells are always written together in one
  transaction. Blocks are bookings with `source: 'block'`.
- **Time:** venue time is Asia/Kolkata everywhere. Dates are `YYYY-MM-DD`
  strings, times of day are minutes from midnight (`startMin`, `endMin`),
  instants are epoch milliseconds (numbers, not Firestore Timestamps). Use
  `istNow(Date.now())`, `startAtMs(date, min)`, never `new Date().getHours()`.
- **Money:** whole rupees. Payment is at the venue; there is no online payment
  yet. "Refund" amounts are computed from the policy and recorded, not paid out.
- **Soft delete:** bookings are never deleted. Cancel changes status and frees
  the cells; archive hides a finished booking (`archived: true`).

## 2. Data (see `types.ts` for the exact shapes)

| Document | Type | Who writes |
|---|---|---|
| `turfConfig/settings` | `TurfSettings` | staff |
| `turfConfig/hours` | `TurfHours` (`week.mon..sun = {open, from:"HH:mm", to:"HH:mm"}`) | staff |
| `turfSpecialDates/{date}` | `SpecialDate` (`{date, open, from?, to?, reason?}`), overrides the weekly hours | staff |
| `turfPricingRules/{id}` | `PricingRule` | staff |
| `turfOffers/{id}` | `BookingOffer` (display fields + optional discount) | staff |
| `turfDays/{date}` | `DayLedger` | members only through a booking transaction; staff |
| `turfBookings/{code}` | `TurfBooking` | members: own hold / confirm / cancel; staff: anything |
| `turfAudit/{id}` | `AuditEntry` | staff, append-only |

Times saved by the admin app must be zero-padded `HH:mm` on the hour or half
hour (`normalizeTime`), because the rules parse them. A closing time of `00:00`
or `24:00` means midnight.

## 3. Engine API (already written: use it)

`toMinutes, hhmm, normalizeTime, cellKey, keyToMinutes, clock, rangeLabel,
durationLabel, istNow, startAtMs, addDays, dayIndex, weekdayOf, isDateKey,
bookableDates, hoursFor, isAligned, cellsFor, overlaps, isLive, occupiedRanges,
conflicts, rangeState, checkRange, ConflictError, takeCells, releaseCells,
rateAt, priceRange, offerApplies, discountOf, quote, buildSlots,
durationOptions, customStarts, toggleSlot, CONSECUTIVE_MESSAGE, newBookingCode,
displayStatus, isActive, refundFor, bookingsOutsideHours, daySummary`

Key behaviours:
- `hoursFor(ctx, date)` -> `{open, fromMin, toMin, reason?, special?}`: turf
  status, then a special date, then the weekly hours.
- `buildSlots(ctx, ledger, date, userId, nowMs)` -> fixed slots with
  `state: 'available' | 'booked' | 'held' | 'blocked' | 'past' | 'mine'` and `price`.
- `customStarts(ctx, ledger, date, lengthMin, userId, nowMs)` -> every half-hour
  start that fits a custom booking.
- `toggleSlot(selected, slot)` -> keeps a multi-slot selection consecutive, or
  returns `error: CONSECUTIVE_MESSAGE`.
- `checkRange(ctx, ledger, {date,startMin,endMin}, nowMs, {staff?})` ->
  `{ok, code?, message?, warning?}`. Conflicts are always fatal; staff may
  override hours and get a `warning`.
- `quote(ctx, {date,startMin,endMin}, {isFirstBooking})` -> `{base, lines,
  discount, total, offerId, offerTitle}` (all null/0 when no price is set).
- `refundFor(settings, booking, nowMs)` -> `{allowed, hoursLeft, percent, amount}`.
- `displayStatus(booking, nowMs)` -> `held | confirmed | completed | cancelled | expired | archived`.
- `takeCells(ledger, startMin, endMin, cell, nowMs)` throws `ConflictError`.
- `bookingsOutsideHours(bookings, ctx, nowMs)` -> active bookings that new hours
  would strand. `daySummary(...)` -> dashboard numbers.

## 4. Member app building blocks (already written)

- `src/store/turfStore.ts`: `useTurfStore` (profile, ui, hours, sports, offers,
  `settings: TurfSettings | null`, `pricing`, `specials`, `loaded`) and
  `useTurfContext()` -> `TurfContext` for the engine. `settings === null` means
  staff have not opened booking yet.
- `src/services/turf-booking.ts`:
  `subscribeToDay(date, onChange(ledger|null), onError)`,
  `subscribeToMyBookings(userId, onChange, onError)`,
  `subscribeToBooking(id, onChange, onError)`,
  `startBooking(request)` -> `TurfBooking` (a hold when `holdMinutes > 0`, else confirmed; throws `SlotTakenError`),
  `confirmBooking(booking, {name, phone})` (throws `HoldExpiredError`),
  `cancelBooking(booking, refund, reason)`.
  All of them also work in the dev demo mode (in-memory, same engine).
- UI kit: `src/components/ui/*` (`Screen`, `ScreenHeader`, `Card`, `Button`
  (`variant: primary|secondary|ghost|danger`, `size: sm|md`), `Chip`, `Badge`,
  `EmptyState`, `TextField`, `Skeleton`), `ThemedText` (`type`: `title, subtitle,
  heading2, heading3, body, small, smallBold, caption, label, defaultSemiBold`).
- Theming rules: styles are `themed(() => StyleSheet.create({...}))`; colours
  come from `Colors` (`@/constants/theme`); text on brand/photo surfaces uses
  `Colors.onBrand` / `Colors.onBrandSoft`. Every screen must be readable in
  both light and dark mode. Never use `Colors.primary` as a button background
  on a dark surface.
- Routes are files under `src/app` (Expo Router, typed routes: cast new paths
  `as Href`). Existing turf routes: `(tabs)/turf.tsx`, `turf/book.tsx`,
  `turf/coaching/*`.

## 5. Admin app building blocks (already written)

- `@/data/turf-hooks`: `useTurfContext()` -> `{ctx, settings, saved, loading}`,
  `useDay(date)`, `useBookingsOn(date)`, `useBookingsFrom(date)`, `useNow()`.
- `@/data/turf-booking-actions`: `staffBook(input)`, `staffCancel(booking,
  {reason, note, refund})`, `staffArchive(booking, archived)`,
  `setPaymentStatus(booking, status)`, `checkInBooking(booking)`,
  `CANCEL_REASONS`, `BLOCK_REASONS`. They are transactional and already write
  the audit log.
- `@/data/turf-audit`: `logAudit({action, target?, before?, after?, reason?})`.
  Call it after every configuration save.
- `@/data/repo`: `repo().set/update/add/remove/setMany/mutate`; `@/data/hooks`:
  `useCollection`, `useDocument`. Screens never import `firebase/firestore`.
- `@/ui/kit`: `Page, Card, Section, Row, Title, Body, Label, Button, IconButton,
  Field, Chip, ChipSelect, Toggle, Badge, Stat, Empty, Loading, ErrorNote,
  ListRow, ImageField`; `@/ui/dialog`: `confirm, notify, attempt`; `@/ui/theme`:
  `Colors, Space, Radius, themed, WIDE_BREAKPOINT`. Follow
  `src/app/announcements/[id].tsx` for the loader + keyed form pattern and
  `src/app/checkins.tsx` for day navigation.
- Routes are files under `admin/src/app/turf/`. `[kind]/index.tsx` and
  `[kind]/[id].tsx` are a generic list/editor; a new static route such as
  `turf/calendar.tsx` takes precedence over `[kind]`.

## 6. Security rules design

`firestore.rules` implements this (tests: `firestore.rules.test.js`, the
"turf booking" suite):

- `turfConfig/*`, `turfSpecialDates/*`, `turfPricingRules/*`, `turfOffers/*`:
  read if signed in, write if staff.
- `turfAudit/*`: staff `create` and `read` only; nobody updates or deletes.
- `turfDays/{date}` and `turfBookings/{id}`: read rules as today (day: any
  signed-in member; booking: its owner or staff). Staff may write anything.
  A member write is only valid as part of one transaction containing the
  booking and the day:
  - **Create booking** (`status` `held` or `confirmed`, `userId == auth.uid`,
    `source == 'app'`, `paymentStatus == 'unpaid'`, `payment == 'venue'`,
    allowed keys only): `startMin`/`endMin` ints on the 30-minute grid,
    `1 <= cells.size() <= 8`, `cells.size() * 30 == endMin - startMin`, and
    `cells[i] == key(startMin + 30*i)` for every i (build the `"HHmm"` key in
    rules with integer division and `string()`, zero-padded);
    `startAt == timestamp.date(y,m,d).toMillis() - 19800000 + startMin*60000`
    and `startAt > request.time.toMillis()`; settings exist,
    `settings.status == 'open'`, duration within `minMinutes..maxMinutes`,
    `startAt < now + advanceDays days`; the day is open and the range inside
    its hours (special date document if it exists, else
    `hours.week[weekday]`; closing `<=` opening means 1440); a `held` booking
    has `holdExpiresAt` in `(now, now + 30 min]` and
    `<= now + settings.holdMinutes minutes + 5s slack`; `pricing.discount >= 0`,
    and when `pricing.total` is a number, `total == base - discount`;
    after the transaction (`getAfter`) every one of its cells in the day
    document is `{b: bookingId, u: auth.uid, s: held|booked matching status}`
    (held cells carry `x == holdExpiresAt`, booked cells carry no `x`).
  - **Day write by a member** (create or update; the document carries
    `via: bookingId` and `date == docId`): load that booking with `getAfter`;
    it must belong to the caller and be for this date; the changed cell keys
    (`new.cells.diff(old.cells).affectedKeys()`) must be a subset of the
    booking's cells; if the booking is `held`/`confirmed`, each of its cells
    must have been free before (absent, or already this booking's, or an
    expired hold: `old.s == 'held' && old.x < request.time.toMillis()`); if it
    is `cancelled`, each of its cells must now be absent or unchanged-and-not-
    its-own (so a member can never remove someone else's cell).
  - **Confirm** (`held -> confirmed`): owner only, `request.time.toMillis() <
    resource.data.holdExpiresAt`, only `status, confirmedAt, name, phone`
    change, phone length 10..16, and after the transaction all its cells are
    `booked` with no `x`.
  - **Cancel** (`held|confirmed -> cancelled`): owner only, only `status,
    cancelledAt, cancelledBy ('member'), cancelReason, refund` change, and
    after the transaction none of its cells in the day document belong to it.
    A hold can always be released; a confirmed booking only until
    `settings.cancelCutoffHours` before its start, and the recorded refund can
    never exceed what `settings.cancellationTiers` give at that moment.
  - No member deletes. Keep rule document reads low: one `getAfter` of the
    other document per write plus settings/hours/special on booking create
    (limits: 10 per write, 20 per transaction; ~1000 expressions per request).
- Expressing "for every cell" needs explicit index helpers for i = 0..7
  (rules have no loops).

## 7. Ground rules for everyone

- Stay inside the files you own (listed in your task). Do not edit the engine
  or shared data files unless your task says so; report anything you need.
- Do not start dev servers, emulators or builds, do not install packages, do
  not commit. (Only the rules owner runs the Firestore emulator.)
- This machine is small: run `npx tsc --noEmit -p .` only after finishing a
  file or two, and run Jest by explicit path
  (`npx jest --runTestsByPath <file>`), never the whole suite.
- The repo path contains a space (`PowerHouse Proj`): quote it. Shell heredocs
  with apostrophes break here; create and edit files with the file tools.
- Existing gym features must keep working; add, do not rewrite.
- Finish with `npx tsc --noEmit -p .` and `npx eslint <your files>` clean in the
  app you worked on, and say plainly what is not done.
