import type { Slot } from '@/turf-engine';

export interface LiveSelection {
  /** What can still be booked, always one consecutive block. */
  kept: Slot[];
  /** Why part of the selection dropped out, when the member should be told. */
  lost: 'taken' | 'gone' | null;
}

/** What to tell the member when the grid changed under their selection. */
export const LOST_TEXT: Record<'taken' | 'gone', string> = {
  taken: 'A slot you picked was just taken by someone else, so it was removed from your selection.',
  gone: 'A slot you picked is no longer available, so it was removed from your selection.',
};

/**
 * The member's selection checked against the live grid (buildSlots() or
 * customStarts()). A slot someone else has taken since, or whose time has
 * passed, drops out; what remains is kept up to the first gap, so it stays
 * one consecutive block. A slot that turned into the member's own hold or
 * booking drops out without a message.
 */
export const liveSelection = (picked: Slot[], live: Slot[]): LiveSelection => {
  const kept: Slot[] = [];
  let lost: LiveSelection['lost'] = null;
  let broken = false;
  for (const slot of picked) {
    const current = live.find(s => s.startMin === slot.startMin && s.endMin === slot.endMin);
    if (current?.state === 'available') {
      if (!broken) kept.push(current);
      continue;
    }
    if (kept.length) broken = true;
    if (current?.state === 'booked' || current?.state === 'held' || current?.state === 'blocked') lost = 'taken';
    else if (current?.state !== 'mine') lost = lost ?? 'gone';
  }
  return { kept, lost };
};
