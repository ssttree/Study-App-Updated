// The colours for session types, subjects and missed reasons. Each has a
// default, and you can pick your own in Settings or from the planner. Kept in
// one place so every screen changes together.

import { getSettings, saveSettings } from './db';
import { STUDY_TYPES, SUBJECT_COLOUR, NO_SUBJECT_COLOUR, type StudyType } from './planner/studytime';

export type ColourGroup = 'types' | 'subjects' | 'misses';

export const MISS_COLOUR: Record<string, string> = { busy: '#7cb7ff', tired: '#c3a6ff', lazy: '#f28b82' };
/** Your own missed reasons take the next of these, in order. */
export const OWN_MISS_COLOURS = ['#f6c177', '#8bd3a8', '#f5a3c7', '#9ccfd8', '#e0c080', '#b4b8ff'];

const DEFAULT_TYPE = Object.fromEntries(STUDY_TYPES.map((t) => [t.id, t.colour])) as Record<StudyType, string>;

export const colours = $state<{ types: Record<string, string>; subjects: Record<string, string>; misses: Record<string, string> }>({
  types: {},
  subjects: {},
  misses: {},
});

const HEX = /^#[0-9a-f]{6}$/i;
function clean(m: Record<string, string> | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(m ?? {}).filter(([, v]) => HEX.test(v)));
}

/** Reads your colours from settings. Called once at start, and after a sync. */
export async function loadColours(): Promise<void> {
  const c = (await getSettings()).colours;
  colours.types = clean(c?.types);
  colours.subjects = clean(c?.subjects);
  colours.misses = clean(c?.misses);
}

export function typeColour(t: StudyType): string {
  return colours.types[t] ?? DEFAULT_TYPE[t];
}
export function subjectColour(s: string | undefined): string {
  if (!s) return NO_SUBJECT_COLOUR;
  return colours.subjects[s] ?? SUBJECT_COLOUR[s] ?? NO_SUBJECT_COLOUR;
}
/** `n` is the place of your own reason among your reasons, for its default. */
export function missColour(r: string, n = 0): string {
  return colours.misses[r] ?? MISS_COLOUR[r] ?? OWN_MISS_COLOURS[Math.max(0, n) % OWN_MISS_COLOURS.length];
}

export function defaultColour(group: ColourGroup, key: string, n = 0): string {
  if (group === 'types') return DEFAULT_TYPE[key as StudyType] ?? NO_SUBJECT_COLOUR;
  if (group === 'subjects') return SUBJECT_COLOUR[key] ?? NO_SUBJECT_COLOUR;
  return MISS_COLOUR[key] ?? OWN_MISS_COLOURS[n % OWN_MISS_COLOURS.length];
}

/** Sets one colour (null puts the default back) and saves it. */
export async function setColour(group: ColourGroup, key: string, value: string | null): Promise<void> {
  const next = { ...colours[group] };
  if (value && HEX.test(value)) next[key] = value.toLowerCase();
  else delete next[key];
  colours[group] = next;
  const s = await getSettings();
  await saveSettings({ ...s, colours: { ...s.colours, [group]: next } });
}

/** Every colour back to the defaults. */
export async function resetColours(): Promise<void> {
  colours.types = {};
  colours.subjects = {};
  colours.misses = {};
  const s = await getSettings();
  const { colours: _gone, ...rest } = s;
  await saveSettings(rest);
}
