// When missed reasons were last reset. Kept on its own so the database and
// sync code can use it without pulling in the rest of the planner.

/** A date key and minutes into that study day (past 24:00 for the small hours before the day starts). */
export type MissReset = { date: string; minutes: number };

/** The later of two resets, so an older copy of the settings can never undo one. */
export function laterReset(a?: MissReset | null, b?: MissReset | null): MissReset | undefined {
  if (!a) return b ?? undefined;
  if (!b) return a;
  if (a.date !== b.date) return a.date > b.date ? a : b;
  return a.minutes >= b.minutes ? a : b;
}
