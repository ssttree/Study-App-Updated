// The shapes of everything the app stores. Kept in one place so later
// features (problem practice, planner, progress) can add their own records
// next to these without touching the flashcard ones.

export type TypingMode = 'off' | 'always' | 'optional';

/** A card can follow its deck's typing setting or pick its own. */
export type CardTypingMode = 'deck' | TypingMode;

/** basic: front asks, back answers. reversed: also asks back to front. */
export type CardType = 'basic' | 'reversed';

/** Which way round a card is being asked. Basic cards only use 'forward'. */
export type Direction = 'forward' | 'reverse';

export interface Deck {
  id: string;
  name: string;
  subject: string;
  module: string;
  typingDefault: TypingMode;
  created: number;
  updated: number;
}

/**
 * FSRS memory state for one direction of a card. Dates are stored as
 * millisecond timestamps so backups are plain JSON.
 */
export interface FsrsState {
  due: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  /** 0 New, 1 Learning, 2 Review, 3 Relearning (same numbers as ts-fsrs). */
  state: 0 | 1 | 2 | 3;
  lastReview?: number;
}

export interface Card {
  id: string;
  deckId: string;
  topic: string;
  tags: string[];
  type: CardType;
  typing: CardTypingMode;
  /** Markdown with Obsidian-style $inline$ and $$display$$ maths. */
  front: string;
  back: string;
  /**
   * What a typed answer is checked against, written plainly
   * (e.g. "barium, calcium" or "N2 + 3H2 <=> 2NH3"). Empty means use the
   * first line of the back. "|" separates other accepted answers.
   */
  answer?: string;
  /** Optional picture shown on the front, stored as a data URL. */
  image?: string;
  /** Optional picture shown with the answer, stored as a data URL. */
  backImage?: string;
  /** Where the card came from, e.g. "manual" or "anki:Chem deck". */
  source: string;
  fsrs: FsrsState;
  /** Only used when type is 'reversed'. */
  fsrsReverse?: FsrsState;
  created: number;
  updated: number;
}

/** One rating of one card. Never edited, used later for stats and the FSRS optimiser. */
export interface ReviewLog {
  id: string;
  cardId: string;
  direction: Direction;
  /** 1 Again, 2 Hard, 3 Good, 4 Easy */
  rating: 1 | 2 | 3 | 4;
  /** The card's state before this review (0 means it was a new card). */
  stateBefore: 0 | 1 | 2 | 3;
  reviewedAt: number;
  elapsedDays: number;
  scheduledDays: number;
  /** How long the card was on screen, in milliseconds. */
  durationMs: number;
  /** What was typed, for typed-answer reviews. */
  typedAnswer?: string;
}

export interface Settings {
  /** Target recall chance FSRS aims for, 0.9 normally, 0.95 before exams. */
  retention: number;
  newPerDay: number;
  /** Hour the study day rolls over, so a late night review counts for that day. */
  dayStartHour: number;
  /** Length of the evening problem block, in minutes. */
  problemMinutes: number;
  /** Textbook question levels to practise. Missing means all of them. */
  levels?: ProblemLevel[];
  /**
   * In the Extension subjects: practise only the Extension questions, or only
   * the Advanced ones the textbook mixes in. Missing means both.
   */
  courseChoice?: CourseChoice;
  /** Study you aim for each week, in minutes, by subject. */
  weeklyGoals?: Record<string, number>;
  /** Your own colours, as #rrggbb: by session type, subject and missed reason. */
  colours?: { types?: Record<string, string>; subjects?: Record<string, string>; misses?: Record<string, string> };
  /** Pairs of questions you said are not the same ("idA|idB"), so Find duplicates stops showing them. */
  notDuplicates?: string[];
  /** Subjects you've dropped: their data was deleted and they're left out of every list. */
  removedSubjects?: string[];
  lastBackupAt?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  retention: 0.9,
  newPerDay: 20,
  dayStartHour: 4,
  problemMinutes: 35,
};

export const SUBJECTS = [
  'Maths Advanced',
  'Maths Extension 1',
  'Maths Extension 2',
  'English Advanced',
  'Chemistry',
  'Business Studies',
  'Engineering Studies',
] as const;

// Problem practice. FSRS schedules skills (one subtopic, usually one SmarterEd
// worksheet), not single questions, so you practise the method rather than
// remembering the answer to one question.

export interface Skill {
  id: string;
  subject: string;
  name: string;
  /** Wider topic it belongs to, like "F2 Polynomials" or "Module 3: Reactive Chemistry". */
  topic: string;
  /** Short syllabus code from the worksheet, like "F2" or "M3". */
  code: string;
  /** Set for sub-skills split out of a broad worksheet. */
  parentId?: string;
  /** Optional syllabus dot point, like "ME-F2.1". */
  dotPoint?: string;
  /** Only skills taught in class (switched on) join the schedule. */
  on: boolean;
  fsrs: FsrsState;
  created: number;
  updated: number;
}

/** The maths course a question belongs to. */
export type Course = 'adv' | 'ext1' | 'ext2';
/** extension: only an Extension subject's own questions. advanced: only the ones from the course below. */
export type CourseChoice = 'extension' | 'advanced';

export type ProblemSource = 'smartered' | 'atarnotes' | 'snip' | 'typed' | 'textbook';

/** How hard the textbook says a question is: Maths In Focus colours its question numbers this way. */
export type ProblemLevel = 'foundation' | 'mastery' | 'complex';

export interface Problem {
  id: string;
  skillId: string;
  source: ProblemSource;
  /** Where it came from, like "2016 HSC Q2" or "NESA 2019 Sample Exam Q2". */
  label: string;
  /** The worksheet or topic test it was imported from. */
  from: string;
  /** Used to skip questions already imported, e.g. the SmarterEd header. */
  key: string;
  marks: number;
  mc: boolean;
  /** Correct letter for multiple choice, once known. */
  answerLetter?: string;
  /** Ids in the images store, kept apart so lists of problems stay light. Empty for a typed question. */
  questionImage: string;
  solutionImage?: string;
  /** A typed question and its answer or marking guideline (Markdown with maths), used instead of pictures. */
  questionText?: string;
  solutionText?: string;
  /** Textbook level (Foundation, Mastery, Complex), when the book gives one. */
  level?: ProblemLevel;
  /** Position in the worksheet, to keep the original order. */
  order: number;
  created: number;
  /** The PDF it was cut from and the page it starts on (1 is the first), for fixing the crop by hand. */
  origin?: { file: string; page?: number };
  /** Advanced, Extension 1 or Extension 2, from the textbook's EXT1 marks or the SmarterEd header. */
  course?: Course;
  /** Marked as not captured properly (bad crop, missing part), to find and fix later. */
  flag?: { note: string; at: number };
}

/** A PDF kept on this device after an import, so a question can open the page it came from. Not synced. */
export interface SourcePdf {
  /** The file name, e.g. "Ext 1 Ch 02 Vectors.pdf". */
  name: string;
  data: Blob;
  size: number;
  saved: number;
}

export type MethodChoice = 'yes' | 'partly' | 'no';
export type MistakeTag = 'slip' | 'content' | 'misread' | 'time';

/** One go at one problem on paper. Never edited, used for weak spots later. */
export interface Attempt {
  id: string;
  problemId: string;
  skillId: string;
  at: number;
  /** 1 Again, 2 Hard, 3 Good, 4 Easy */
  rating: 1 | 2 | 3 | 4;
  method: MethodChoice;
  confusedWith?: string;
  mistake?: MistakeTag;
  /** Multiple choice letter picked, if any. */
  picked?: string;
  seconds: number;
  /** The skill's state before (0 means it was new). */
  stateBefore: 0 | 1 | 2 | 3;
  /** Test prep plan this attempt was part of, if any. */
  planId?: string;
}

export type AssessmentKind = 'test' | 'exam' | 'assignment';

/** Days before an assessment that each prep stage starts. */
export interface RampDays {
  build: number;
  focus: number;
  final: number;
}

/**
 * An assessment: a class test, an exam (trials or HSC) or an assignment.
 * Started life as a problem practice "test plan", so the store keeps that
 * name and the newer fields are optional for plans made before the planner.
 */
export interface TestPlan {
  id: string;
  name: string;
  subject: string;
  /** Test day as a timestamp (local midnight). */
  date: number;
  skillIds: string[];
  created: number;
  /** Missing means a class test. */
  kind?: AssessmentKind;
  /** Percent of the course mark, if known. */
  weighting?: number;
  /** Custom ramp for this one; missing means the default for its kind. */
  ramp?: RampDays;
  /** Flashcard decks in scope: their cards aim for 95% recall in the focus stage. */
  deckIds?: string[];
  /** Filled in afterwards. */
  mark?: number;
  outOf?: number;
  /** Skills that went badly, pulled forward in the schedule. */
  badSkillIds?: string[];
  /** Start time on the day as HH:MM, when known. */
  time?: string;
  /** The school's task notification, when it was uploaded. */
  notification?: TaskNotification;
  /**
   * Extension subjects: which course's questions test prep uses. Missing means
   * Extension only, since an Extension test examines the Extension work.
   */
  course?: CourseChoice | 'both';
}

// Assessment task notifications (see planner/notification.ts).

/** A table row: cells, each a list of paragraphs. Paragraphs outside tables are one-cell rows. */
export type Row = string[][];

export interface NotificationSection {
  heading: string;
  rows: Row[];
}

/** One possible date. Notifications for subjects with several classes give one per class. */
export interface DateOption {
  /** Date key, YYYY-MM-DD. */
  date: string;
  /** HH:MM, when the notification gives a time. */
  time?: string;
  /** Which class it is for, like "12CHEMA (Line 2)", when there is more than one date. */
  label?: string;
}

/** What is kept on an assessment so its notification can be read in the app. */
export interface TaskNotification {
  fileName: string;
  /** The original file, in the images store. */
  fileId?: string;
  uploaded: number;
  sections: NotificationSection[];
  dateOptions: DateOption[];
  /** Things worth checking with the teacher, like a submission week that differs from the date. */
  warnings: string[];
}

// Planner and homework.

export type TaskType = 'classwork' | 'smartered' | 'assignment' | 'other';
export type TaskStatus = 'open' | 'done' | 'dropped';
/** desk: needs a desk, never planned on the bus. flashcards: card work, best on the bus. */
export type StudyPlace = 'desk' | 'flashcards';

export interface Task {
  id: string;
  title: string;
  /** One of SUBJECTS, or empty when not known. */
  subject: string;
  type: TaskType;
  /** Due date as a local date key, YYYY-MM-DD. */
  due: string;
  /** Time estimate in minutes. */
  minutes: number;
  /** Minutes already done, for tasks split over more than one window. */
  spent: number;
  required: boolean;
  /** Where it can be done. Missing means desk study. */
  study?: StudyPlace;
  status: TaskStatus;
  notes: string;
  /** How many times it was planned for a day and not finished. */
  carryOvers: number;
  /** Date key of the last plan it was carried over from, so it only counts once a day. */
  carriedFrom?: string;
  /** Practice skills for a SmarterEd set (one per worksheet). Use taskSkillIds() to read. */
  skillIds?: string[];
  /** Older single-skill link, from before a task could have several worksheets. */
  skillId?: string;
  /** Assignment milestone: the assessment it belongs to. */
  assessmentId?: string;
  /** Attached PDFs, kept in the images store. Use taskAttachments() to read. */
  attachments?: { id: string; name: string }[];
  /** Older single attachment. */
  attachmentId?: string;
  attachmentName?: string;
  created: number;
  finished?: number;
}

/** bus: flashcards (and light homework). desk: homework and paper problems. flexible: only optional items. */
/** school: a study period at school, filled with revision (flashcards and problems, no homework). */
export type WindowKind = 'bus' | 'desk' | 'flexible' | 'school';
/** Which weekly template a window belongs to. */
export type Season = 'all' | 'off' | 'soccer';

export interface StudyWindow {
  id: string;
  name: string;
  /** 0 Sunday to 6 Saturday. */
  days: number[];
  /** 24 hour time, HH:MM. */
  start: string;
  minutes: number;
  kind: WindowKind;
  season: Season;
}

export interface Availability {
  windows: StudyWindow[];
  /** Soccer season, as MM-DD, inclusive. */
  soccerStart: string;
  soccerEnd: string;
  /** Training nights in season (0 Sunday to 6 Saturday): desk windows from 4pm vanish. */
  trainingDays: number[];
  /** One-off days, by date key. Replaces the template for that day. */
  overrides: Record<string, StudyWindow[]>;
  /** Study hours (HH:MM): home and school windows are trimmed to fit. Empty or missing means no limit. */
  earliest?: string;
  latest?: string;
  /** False: spare time is left free instead of filled with problems, test prep and revision. Missing means on. */
  autoFill?: boolean;
  /** The weekly planning session (weekly review + look at the week). Missing means Sunday 16:00 for 20 min, null means off. */
  planning?: { day: number; start: string; minutes: number } | null;
  /**
   * 'calendar' (the default): the planner is a plain calendar and you place
   * study on it yourself. 'windows': the old way, where the app fills your
   * weekly study windows.
   */
  planMode?: 'calendar' | 'windows';
  /** Blocks you made for sessions you plan again and again, to drag onto the calendar. */
  blocks?: BlockTemplate[];
  /** Calendar items that repeat, like flashcards every weekday at 8. */
  repeats?: RepeatRule[];
  /**
   * When missed reasons were last reset (a date key and minutes past midnight).
   * Sessions that ended before then are never asked about.
   */
  missReset?: { date: string; minutes: number };
}

/** A calendar item that comes back on set days of the week, at the same time. */
export interface RepeatRule {
  id: string;
  /** Days of the week it's on, 0 Sunday to 6 Saturday. */
  days: number[];
  /** HH:MM. */
  start: string;
  /** First date (YYYY-MM-DD) it's on. */
  from: string;
  /** Last date it's on, once you stop it. */
  until?: string;
  /** What each one is: an event with its name, length, subject, study and description. */
  item: Omit<PlanItem, 'id' | 'windowId' | 'pinned' | 'status' | 'start'>;
  /** Dates you took one off or moved it. */
  except?: string[];
}

/** What a calendar item is for: practice skills and flashcard decks. Empty means nothing chosen. */
export interface StudyPick {
  skillIds?: string[];
  deckIds?: string[];
}

/**
 * What kind of study session a block is.
 * apply: learning or figuring out a skill and how to use it in different situations.
 * practice: going over a skill you already know, for repetition.
 */
export type SessionType = 'apply' | 'practice';

/** A reusable block, like "Chem flashcards, 30 min". Dragging it in makes an event. */
export interface BlockTemplate {
  id: string;
  name: string;
  minutes: number;
  study?: StudyPick;
  session?: SessionType;
  /** The subject it's for, one of SUBJECTS. */
  subject?: string;
  /** A description, copied onto each event made from it. */
  notes?: string;
}

/** event: something you added by hand or dragged in from one of your blocks. */
export type PlanItemKind = 'flashcards' | 'homework' | 'problems' | 'prep' | 'final' | 'event';
export type PlanItemStatus = 'todo' | 'done' | 'skipped';
/** Why a study session was missed: one of the built-in ids (busy, lazy, tired) or your own words. */
export type MissReason = string;
export type BuiltInMissReason = 'busy' | 'lazy' | 'tired';

export interface PlanItem {
  id: string;
  kind: PlanItemKind;
  windowId: string;
  /** HH:MM: placed at this time on the calendar (calendar mode). */
  start?: string;
  minutes: number;
  taskId?: string;
  /** Problem subjects (problems), or the subject being prepped. */
  subjects?: string[];
  assessmentId?: string;
  /** Pinned items stay put when the plan rebuilds. Moving an item pins it. */
  pinned: boolean;
  status: PlanItemStatus;
  /** Opened at least once, so a rebuild leaves it alone. */
  started?: boolean;
  /** Only in flexible windows: fine to skip. */
  optional?: boolean;
  /** Events: the name you gave it. */
  title?: string;
  /** What you chose to study in it. For built-in kinds, this replaces what Start opens. */
  study?: StudyPick;
  /** The block it was dragged in from, if any. */
  blockId?: string;
  /** Apply (learning a skill) or Practice (repetition). Missing means not chosen. */
  session?: SessionType;
  /** A description you write for it: what to do, which pages, what to bring. */
  notes?: string;
  /** Made by a repeat: the rule it comes from. */
  repeatId?: string;
  /** Missed (status skipped): why. A list since you can pick several; older items hold one. */
  missed?: MissReason | MissReason[];
  /** Minutes really spent, measured from flashcard and question times or typed in. */
  actualMinutes?: number;
  /** Study logged afterwards that wasn't on the plan ("Log study time"). */
  extra?: true;
  /** For logged study: a type other than Apply or Practice. */
  loggedType?: 'flashcards' | 'homework' | 'prep' | 'other';
}

export interface DayPlan {
  /** Date key, YYYY-MM-DD. */
  date: string;
  items: PlanItem[];
  built: number;
  /** Set once unfinished homework from this day has been carried over. */
  closed?: boolean;
}

/** A cropped question or solution picture, as a data URL. */
export interface StoredImage {
  id: string;
  data: string;
  width: number;
  height: number;
}

/** The app key, phone inbox and Google Calendar settings. Kept on each device, never synced or in backups. */
export interface SyncConfig {
  /** The APP_KEY set on the Railway server. */
  key: string;
  /** Google calendars the app reads (never changes). Empty means none. */
  workCalendarId: string;
  timetableCalendarId: string;
  /** Other calendars shown on the planner (family, sport, personal), up to three. */
  otherCalendarIds?: string[];
  /** Write due dates and study blocks to the app's own two calendars. */
  pushDue: boolean;
  pushBlocks: boolean;
  /**
   * Whether this device reads and writes Google Calendar. Only one should,
   * usually the laptop; the others get the calendar copy through sync.
   * Missing means yes, for the laptop that was set up before sync existed.
   */
  google?: boolean;
  connected?: boolean;
  lastSync?: number;
  lastError?: string;
}

export const DEFAULT_SYNC: SyncConfig = {
  key: '',
  workCalendarId: '',
  timetableCalendarId: '',
  pushDue: true,
  pushBlocks: true,
};

/** Every skill a homework task is linked to, old or new style. */
export function taskSkillIds(t: Pick<Task, 'skillIds' | 'skillId'>): string[] {
  return t.skillIds ?? (t.skillId ? [t.skillId] : []);
}

/** Every PDF attached to a homework task, old or new style. */
export function taskAttachments(t: Pick<Task, 'attachments' | 'attachmentId' | 'attachmentName'>): { id: string; name: string }[] {
  return t.attachments ?? (t.attachmentId ? [{ id: t.attachmentId, name: t.attachmentName ?? 'PDF' }] : []);
}

// Progress.

/** A real result: a Year 12 assessment or a Year 11 task kept as a baseline. */
export interface Mark {
  id: string;
  subject: string;
  name: string;
  /** Date key, YYYY-MM-DD. */
  date: string;
  mark: number;
  outOf: number;
  /** Rank in the class or cohort, if known, e.g. 6 (of 24). */
  rank?: number;
  rankOf?: number;
  /** Tied rank, written "=5". */
  rankTied?: boolean;
  /** 11 for the Year 11 baseline, 12 for this year. */
  year: 11 | 12;
  /** Progress topics it covered, for recall against result. */
  topics: string[];
  /** The planner assessment it belongs to, if any. */
  assessmentId?: string;
  created: number;
}

/** The Sunday check. Keyed by the Sunday's date key. */
export interface WeeklyReview {
  week: string;
  status: 'done' | 'skipped';
  /** Problem skills picked for extra weight in the coming week's daily mix. */
  focusSkillIds: string[];
  note: string;
  at: number;
}

/** Parts of the app a fix can be about. */
export const FIX_AREAS = ['Flashcards', 'Practice', 'Planner', 'Homework', 'Progress', 'Other'] as const;
export type FixArea = (typeof FIX_AREAS)[number];

/** A bug or improvement noticed while using the app, saved to be fixed later in a batch. */
export interface Fix {
  id: string;
  text: string;
  kind: 'bug' | 'idea';
  area: FixArea;
  /** The screen it was added from, e.g. "#/planner", so it's clear what it was about. */
  where?: string;
  done: boolean;
  created: number;
  doneAt?: number;
  /** Set on every save, so the later change wins when two devices edit it. */
  updated: number;
}
