/**
 * Turf booking: data contract and engine types.
 *
 * This folder is the single implementation of availability, conflict
 * detection, pricing, offers and refunds. It is pure TypeScript (no React, no
 * Firebase, no device time zone) so the member app, the admin app and, later,
 * a server can all run exactly the same logic.
 *
 * EDIT IT HERE ONLY. scripts/sync-turf-engine.mjs copies it verbatim into the
 * admin app (admin/src/shared/turf-engine).
 *
 * Firestore documents (all times are venue time, Asia/Kolkata):
 *   turfConfig/settings      TurfSettings         staff write
 *   turfConfig/hours         TurfHours            staff write
 *   turfSpecialDates/{date}  SpecialDate          staff write (overrides the weekly hours)
 *   turfPricingRules/{id}    PricingRule          staff write
 *   turfOffers/{id}          BookingOffer         staff write
 *   turfDays/{date}          DayLedger            which half-hour cells are taken
 *   turfBookings/{code}      TurfBooking          one per booking or block
 *   turfAudit/{id}           AuditEntry           staff actions, append-only
 */

/** Availability is tracked in half-hour cells; every range is a whole number of cells. */
export const CELL_MINUTES = 30;
/** The longest booking a member can make (the security rules check this many cells). */
export const MAX_MEMBER_CELLS = 8;
export const DAY_MINUTES = 1440;
/** Asia/Kolkata is UTC+5:30 all year. */
export const IST_OFFSET_MINUTES = 330;

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface DayHours {
  open: boolean;
  /** "HH:mm", 24-hour. `to` of "00:00" or "24:00" means midnight. */
  from: string;
  to: string;
}

export interface TurfHours {
  week?: Partial<Record<Weekday, DayHours>>;
  note?: string;
}

/** Overrides the weekly hours for one date: closed, or special hours. Document id = date. */
export interface SpecialDate {
  date: string;
  open: boolean;
  from?: string;
  to?: string;
  reason?: string;
}

export interface CancellationTier {
  /** Applies when at least this many hours remain before the start. */
  hoursBefore: number;
  refundPercent: number;
}

export interface TurfSettings {
  /** Turf-wide switch. Closed means no new bookings at all. */
  status: 'open' | 'closed';
  closedReason?: string;
  turfType?: string;
  /** Length of the automatically generated fixed slots. */
  slotMinutes: number;
  minMinutes: number;
  maxMinutes: number;
  /** Members can book today plus this many days minus one. */
  advanceDays: number;
  /** Allow custom start times on the half hour, not just the fixed slots. */
  customTimes: boolean;
  /** How long a slot is held during checkout. 0 books immediately. */
  holdMinutes: number;
  /** Used where no pricing rule matches. null shows no price. */
  basePricePerHour: number | null;
  /** Members can cancel in the app until this many hours before the start. */
  cancelCutoffHours: number;
  cancellationTiers: CancellationTier[];
}

/** Engine defaults used until staff save their own settings. Logic defaults, not business content. */
export const DEFAULT_SETTINGS: TurfSettings = {
  status: 'open',
  slotMinutes: 60,
  minMinutes: 60,
  maxMinutes: 180,
  advanceDays: 7,
  customTimes: true,
  holdMinutes: 5,
  basePricePerHour: null,
  cancelCutoffHours: 2,
  cancellationTiers: [],
};

export interface PricingRule {
  id: string;
  name: string;
  /** 0 = Sunday ... 6 = Saturday. Empty = every day. */
  days?: number[];
  /** Specific dates (YYYY-MM-DD). Empty = any date. */
  dates?: string[];
  /** "HH:mm" window. Blank = all day. */
  from?: string;
  to?: string;
  pricePerHour: number;
  /** Higher wins. Ties go to the more specific rule. */
  priority?: number;
  active?: boolean;
  order?: number;
}

export interface BookingOffer {
  id: string;
  title: string;
  description?: string;
  badge?: string;
  imageUrl?: string;
  /** Without a discount the offer is display-only. */
  discountType?: 'none' | 'percent' | 'flat';
  discountValue?: number;
  maxDiscount?: number | null;
  minAmount?: number | null;
  days?: number[];
  from?: string;
  to?: string;
  /** Inclusive play dates the offer covers. */
  startDate?: string;
  endDate?: string;
  firstBookingOnly?: boolean;
  active?: boolean;
  order?: number;
}

export type CellState = 'held' | 'booked' | 'blocked';

/** One taken half-hour. Holds no name or phone. */
export interface Cell {
  /** Booking id. */
  b: string;
  /** Owner uid ("staff:<uid>" for front-desk bookings and blocks). */
  u: string;
  s: CellState;
  /** Hold expiry, epoch ms. Only on held cells. */
  x?: number;
}

/** turfDays/{date}: the taken cells of one day, keyed "HHmm". */
export interface DayLedger {
  date: string;
  cells: Record<string, Cell>;
  /** Booking id of the last member write; the security rules use it to find that booking. */
  via?: string;
}

export type BookingStatus = 'held' | 'confirmed' | 'cancelled' | 'expired';
export type BookingSource = 'app' | 'walkin' | 'phone' | 'whatsapp' | 'block';
/** What people see: adds completed (derived from time), expired holds and archived. */
export type DisplayStatus = 'held' | 'confirmed' | 'completed' | 'cancelled' | 'expired' | 'archived';

export interface BookingPricing {
  base: number | null;
  discount: number;
  total: number | null;
  offerId?: string | null;
  offerTitle?: string | null;
}

export interface TurfBooking {
  /** The booking code shown to the customer, e.g. TRF48291034. Also the document id. */
  id: string;
  userId: string;
  name: string;
  phone: string;
  sportId: string;
  sportName: string;
  date: string;
  startMin: number;
  endMin: number;
  /** "HHmm" keys of the cells this booking holds in turfDays/{date}. */
  cells: string[];
  /** Start as epoch ms. */
  startAt: number;
  status: BookingStatus;
  holdExpiresAt?: number | null;
  payment: 'venue';
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  pricing: BookingPricing;
  source: BookingSource;
  note?: string;
  /** Epoch ms throughout, so the engine never touches Firebase types. */
  createdAt: number;
  confirmedAt?: number;
  cancelledAt?: number;
  cancelledBy?: 'member' | 'staff';
  cancelReason?: string;
  refund?: { percent: number; amount: number };
  /** Soft delete: hidden from the working lists, never removed from the database. */
  archived?: boolean;
  archivedAt?: number;
  archivedBy?: string;
  checkedInAt?: number;
}

export interface AuditEntry {
  id?: string;
  at: number;
  staffId: string;
  staffEmail?: string | null;
  /** Short verb phrase, e.g. "Changed opening hours", "Cancelled booking". */
  action: string;
  target?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
}

/** Everything the engine needs to answer "what is available, and what does it cost?". */
export interface TurfContext {
  settings: TurfSettings;
  hours: TurfHours;
  specials: SpecialDate[];
  pricing: PricingRule[];
  offers: BookingOffer[];
}

export type SlotState = 'available' | 'booked' | 'held' | 'blocked' | 'past' | 'mine';

export interface Slot {
  startMin: number;
  endMin: number;
  label: string;
  state: SlotState;
  /** Price of this slot before offers; null when staff have set no price. */
  price: number | null;
}

export interface PriceLine {
  fromMin: number;
  toMin: number;
  pricePerHour: number;
  amount: number;
  ruleId?: string;
}

export interface Quote extends BookingPricing {
  lines: PriceLine[];
}
