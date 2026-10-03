import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  FirestoreError,
} from 'firebase/firestore';
import { db } from './firebaseConfig';
import { demo, isDemoMode } from './demo';
import { MembershipPlan } from '@/constants/membership';

export type MembershipRequestStatus = 'pending' | 'approved' | 'rejected';

export interface MembershipRequest {
  id?: string;
  userId: string;
  userName: string;
  userEmail: string;
  planId: string;
  planName: string;
  months: number;
  priceInr: number;
  status: MembershipRequestStatus;
  requestedAt: Timestamp;
  /** Set by staff in the admin app when they approve or decline. */
  decidedAt?: Timestamp;
  decidedBy?: string;
}

/**
 * One open request per member, so repeated taps update the same document
 * rather than filling the collection with duplicates.
 */
const requestId = (userId: string) => userId;

/**
 * Records that a member wants a plan.
 *
 * Members deliberately cannot set `membershipPlan` or `membershipExpiry` on
 * their own profile - the Firestore rules block it, because that is what the
 * gym charges against. Staff review this request and apply the plan from the
 * admin app, which is also where payment is taken.
 */
export const requestMembershipPlan = async (
  user: { id: string; name: string; email: string },
  plan: MembershipPlan,
) => {
  if (isDemoMode()) {
    demo.setMembershipRequest({
      id: user.id,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      planId: plan.id,
      planName: plan.name,
      months: plan.months,
      priceInr: plan.priceInr,
      status: 'pending',
      requestedAt: Timestamp.now(),
    });
    return;
  }
  await setDoc(doc(db, 'membershipRequests', requestId(user.id)), {
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    planId: plan.id,
    planName: plan.name,
    months: plan.months,
    priceInr: plan.priceInr,
    status: 'pending' satisfies MembershipRequestStatus,
    requestedAt: serverTimestamp(),
  });
};

/** Withdraws a pending request. */
export const cancelMembershipRequest = async (userId: string) => {
  if (isDemoMode()) return demo.setMembershipRequest(null);
  await setDoc(
    doc(db, 'membershipRequests', requestId(userId)),
    { status: 'rejected' satisfies MembershipRequestStatus },
    { merge: true },
  );
};

/** Live view of this member's request, so staff approval reflects immediately. */
export const subscribeToMembershipRequest = (
  userId: string,
  onChange: (request: MembershipRequest | null) => void,
  onError: (error: FirestoreError) => void,
) =>
  isDemoMode()
    ? demo.subscribeMembershipRequest(onChange)
    : onSnapshot(
    doc(collection(db, 'membershipRequests'), requestId(userId)),
    snapshot =>
      onChange(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as MembershipRequest) : null),
    onError,
  );

const DECISION_VISIBLE_DAYS = 14;

/**
 * The staff decision to tell the member about, if any. A member withdrawing
 * their own request also leaves it 'rejected', so only a request with
 * `decidedBy` (written by the admin app) counts as a staff decision. Old
 * decisions stop showing after two weeks.
 */
export const recentDecision = (
  request: MembershipRequest | null,
  now: Date = new Date(),
): { kind: 'approved' | 'declined'; planName: string } | null => {
  if (!request || request.status === 'pending' || !request.decidedBy) return null;
  const decidedMs = request.decidedAt?.toMillis?.();
  if (!decidedMs || now.getTime() - decidedMs > DECISION_VISIBLE_DAYS * 86_400_000) return null;
  return { kind: request.status === 'approved' ? 'approved' : 'declined', planName: request.planName };
};
