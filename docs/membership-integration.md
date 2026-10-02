# Membership approval: integration design

**Status:** proposal, no code written
**Spans:** `PowerHouse-UserApp` (member app), `PowerHouse-FitnessStudio` (staff app), `PowerHouse-Backend/fitness` (Spring)

The member app can now let a member choose a plan. Nothing can approve it. This
document explains why that is not a missing screen, and what it would take to
close properly.

---

## 1. Where things actually stand

The two apps are separate systems that share no data.

| | Member app | Staff app |
| --- | --- | --- |
| Repo | `PowerHouse-UserApp` | `PowerHouse-FitnessStudio` |
| Data store | Firebase Firestore | REST → Spring Boot `:8082/api` |
| Identity | Firebase Auth (email/password) | Spring JWT, `Role = ADMIN \| USER` |
| Firebase client | yes | **none** |
| Expo SDK | 57 | 56 |

The member app writes `membershipRequests` to Firestore. The staff app has no
Firebase client and cannot read it. Today those requests go nowhere.

### The duplication is wider than membership

Both systems independently model the same gym:

| Concept | Member app (Firestore) | Spring |
| --- | --- | --- |
| Person | `users/{uid}` | `Member` (+ `User` for login) |
| Plan | `src/constants/membership.ts` (hardcoded) | `Plan` entity, `PlanController` |
| Attendance | `checkins/{uid}__{date}` | `Attendance`, `Member.lastCheckIn`, `totalVisitsThisMonth` |
| Money | none | `Payment`, `RevenueController` |

Membership approval is the first place this split actually blocks a feature. It
will not be the last.

### Staff-side approval already exists

`MemberController` already exposes what approval needs:

```
PUT   /members/{id}/renew      assign/extend a plan  ← this IS "approve"
PATCH /members/{id}/status     ACTIVE | EXPIRING | EXPIRED | PAUSED
POST  /members/{id}/checkin
```

`Member` already carries `plan` (→ `Plan`), `planStartDate`, `planEndDate`,
`status`. `Payment` records what was charged.

**Nothing needs inventing on the staff side. Only the link is missing.**

---

## 2. Why "just add a Firestore screen to the staff app" fails

It is the obvious move and it does not work:

1. **Authorisation would deny every write.** `firestore.rules` gates staff
   operations on `request.auth.token.admin` — a *Firebase Auth* custom claim.
   Staff authenticate against Spring and have no Firebase identity at all. This
   is verified behaviour, not a guess: see the "lets staff approve a request"
   and "stops a member approving their own request" cases in
   `firestore.rules.test.js`.
2. **Approval would not reach the business records.** Setting
   `status: 'approved'` in Firestore leaves `Member.plan`, `planEndDate` and
   `Payment` untouched, so revenue reporting and expiry alerts never see it.
   Staff would have to repeat the change by hand in the staff app.
3. **It deepens the split.** Two sources of truth for membership, diverging.

---

## 3. Recommended target: Spring owns membership

Spring already owns plans, payments, revenue and member records — everything a
plan change touches. `Plan.PlanType` even already contains `PT_MONTHLY` and
`PT_3MONTHS`, so personal training was anticipated there.

```
Member app ──POST /membership-requests──► Spring ◄──staff app (existing axios/JWT)
     │                                      │
     └── Firestore: profile, check-ins,     └── Member, Plan, Payment, Revenue
         workout logs (member experience)       (system of record)
```

Firestore keeps what it is good at — the member's own phone experience. Spring
keeps what the business runs on.

### 3.1 New Spring entity

```java
@Entity
public class MembershipRequest {
    @Id @GeneratedValue
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    private Member member;          // nullable until matched, see §4

    @ManyToOne(fetch = FetchType.LAZY)
    private Plan plan;              // what was requested

    private String requesterEmail;  // Firebase account that asked
    private String requesterName;

    @Enumerated(EnumType.STRING)
    private RequestStatus status;   // PENDING, APPROVED, REJECTED, WITHDRAWN

    private Instant requestedAt;
    private Instant decidedAt;
    private String decidedByUsername;
    private String staffNote;

    public enum RequestStatus { PENDING, APPROVED, REJECTED, WITHDRAWN }
}
```

### 3.2 New endpoints

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| `POST` | `/membership-requests` | member | Raise/replace own pending request |
| `GET` | `/membership-requests/mine` | member | Poll own request status |
| `DELETE` | `/membership-requests/mine` | member | Withdraw |
| `GET` | `/membership-requests?status=PENDING` | staff | Approvals queue |
| `POST` | `/membership-requests/{id}/approve` | staff | Approve |
| `POST` | `/membership-requests/{id}/reject` | staff | Reject with note |

**Approve must be one transaction**, otherwise a member can be marked approved
without being charged:

1. set `MembershipRequest.status = APPROVED`, stamp `decidedAt`/`decidedBy`
2. call the existing renew logic → set `Member.plan`, `planStartDate`,
   `planEndDate = start + plan.durationDays`, `status = ACTIVE`
3. create a `Payment` row (`amount = plan.price`, `planName`, mode chosen by staff)

Reuse the service `MemberController.renew` already calls. Do not duplicate the
date arithmetic.

---

## 4. The crux: identity

This is the real work, and the decision that must be made first.

Firebase and Spring have no shared notion of a person. To attach a request to a
`Member`, Spring must learn who the Firebase caller is.

**Option A — Spring verifies Firebase ID tokens (recommended).**
Add `firebase-admin` to Spring; a filter validates the `Authorization: Bearer
<Firebase ID token>` on member-facing routes and resolves a `Member`. Staff
routes keep the existing Spring JWT. One login for members, no new passwords.
Cost: a Firebase Admin credential on the server, and a second auth path in
Spring Security.

**Option B — members also hold a Spring account.**
Member app logs into Spring in addition to Firebase. No new Spring dependency,
but two passwords and two account lifecycles — poor for members and a support
burden.

**Option C — staff match requests manually.**
Requests arrive unlinked; staff pick the matching member in the queue. Cheapest
to build, works day one, but is manual and error-prone at volume.

### Matching a Firebase account to a `Member`

Whichever option: `Member.phone` is `nullable = false, unique`, `Member.email`
is nullable and **not** unique. Firebase accounts are keyed by email. So:

- email is the natural join key but is not currently unique or mandatory;
- either make `Member.email` unique + required, or collect phone during member
  onboarding and join on that;
- until then, expect unmatched requests — which is why `MembershipRequest.member`
  is nullable above.

**This needs deciding before any code.**

---

## 5. Plan catalogue alignment

The member app hardcodes plans in `src/constants/membership.ts`; Spring has a
`Plan` table. These must reconcile, with Spring as the source and the app
fetching rather than hardcoding.

| Poster plan | Price | Spring `PlanType` |
| --- | --- | --- |
| Gym Monthly | ₹1,000 (+₹1,000 advance) | `MONTHLY` |
| Gym 3 Months | ₹2,500 | `QUARTERLY` |
| Gym 6 Months | ₹4,500 | `HALF_YEARLY` |
| Gym Yearly | ₹8,000 | `YEARLY` |
| PT Monthly | ₹3,500 | `PT_MONTHLY` |
| PT 3 Months | ₹9,000 | `PT_3MONTHS` |
| PT 6 Months | ₹12,000 | **missing** |
| PT Yearly | ₹15,000 | **missing** |

**Two concrete gaps:**

1. `PlanType` has no value for PT 6-month or PT yearly. Add `PT_6MONTHS` and
   `PT_YEARLY`, or drop the type enum in favour of `durationDays` (which
   already exists and is more flexible).
2. **The monthly gym advance has nowhere to live.** `Plan` has a single `price`;
   the poster's ₹1,000 joining advance is a separate one-off. Either add
   `joiningFeeInr` to `Plan`, or record it as its own `Payment` row on first
   approval. Today it would silently vanish from revenue.

Also worth fixing while here: `Plan.price` and `Payment.amount` are `double`.
Money in binary floating point accumulates error; `BigDecimal` is the correct
type for currency.

---

## 6. Changes per repo

**Spring (`PowerHouse-Backend/fitness`)** — most of the work
- `MembershipRequest` entity, repository, service, controller
- Approve = transaction over request + member renew + payment
- Auth bridge per §4
- `PlanType` additions and the advance/joining fee per §5
- Seed `Plan` rows from the posters

**Staff app (`PowerHouse-FitnessStudio`)** — small, follows existing patterns
- `src/services/membershipRequestService.ts`, mirroring `planService.ts`
- Approvals screen: pending list, approve/reject, payment mode on approve
- Pending count badge on the existing alerts/dashboard surface
- Uses the existing `api.ts` (JWT interceptor) — no Firebase

**Member app (`PowerHouse-UserApp`)** — moderate
- Point plan selection at Spring instead of Firestore
- Fetch the plan catalogue rather than hardcoding it
- Send the Firebase ID token per §4 Option A
- Retire `src/services/membership.ts` and the `membershipRequests` rules block
  in `firestore.rules` (plus its tests) once nothing writes there

---

## 7. Suggested sequence

1. **Decide §4 identity and the §5 join key.** Everything else depends on it.
2. Spring: `Plan` corrections + seed real pricing. Independently useful — the
   staff app's plan screens improve immediately.
3. Spring: `MembershipRequest` + endpoints, staff routes first.
4. Staff app: approvals screen against real endpoints. **Ship here** — staff can
   process requests raised by phone or at the desk even before the member app
   is switched over.
5. Spring: auth bridge.
6. Member app: switch plan selection to Spring, remove the Firestore path.

Steps 1–4 deliver value without touching member-app auth, which is the riskiest
part.

---

## 8. Open questions

1. **Which system owns a member?** Spring `Member` and Firestore `users/{uid}`
   both claim it today. Long-term one must win, or they must be explicitly
   synced.
2. **Should check-ins also move to Spring?** The member app writes `checkins`;
   Spring has `Attendance` and `Member.totalVisitsThisMonth`. Staff attendance
   reporting cannot currently see app check-ins — the same split, already live.
3. **Does approval require payment first?** Approve-then-collect and
   collect-then-approve imply different state machines.
4. **Can a member hold both a gym and a PT plan at once?** `Member.plan` is a
   single `@ManyToOne`, so today the answer is no. The posters read as though
   PT is an add-on.
5. **Correct studio address spelling** — the two posters disagree
   ("Oklipalayam"/"Hidac" vs "Okkilipalayam"/"Hydac").
