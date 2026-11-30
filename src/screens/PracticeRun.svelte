<script lang="ts">
  import ProblemView from '../components/ProblemView.svelte';
  import ProblemEditor from '../components/ProblemEditor.svelte';
  import FlagDialog from '../components/FlagDialog.svelte';
  import { planCourseChoice, withCourse } from '../lib/practice/course';
  import SessionTicked from '../components/SessionTicked.svelte';
  import { copiesOf } from '../lib/practice/edit';
  import { getTask, recordAttempt } from '../lib/db';
  import { plural } from '../lib/load';
  import { loadPractice, shortSubject, type PracticeCollection } from '../lib/practice/load';
  import {
    buildDailyMix,
    buildHomeworkSet,
    buildPickedSet,
    buildSkillSet,
    buildTestPrep,
    costMinutes,
    makeAttempt,
    makeSkillScheduler,
    rateSkill,
    withLevels,
    LEVEL_NAMES,
    workMinutes,
    type MixItem,
  } from '../lib/practice/mix';
  import { practiceStyle } from '../lib/practice/subjects';
  import { formatInterval, previewIntervals, RATINGS, type RatingValue } from '../lib/scheduler';
  import { href } from '../lib/router.svelte';
  import { taskSkillIds, type MethodChoice, type MistakeTag, type Problem, type Skill } from '../lib/types';
  import type { FSRS } from 'ts-fsrs';

  let { parts }: { parts: string[] } = $props();

  interface Done {
    rating: RatingValue;
    method: MethodChoice;
  }

  let data = $state.raw<PracticeCollection | null>(null);
  let items = $state.raw<MixItem[]>([]);
  let results = $state.raw<Done[]>([]);
  let title = $state('');
  let planId: string | undefined;
  let scheduler: FSRS | null = null;
  let index = $state(0);
  let revealed = $state(false);
  let picked = $state<string | null>(null);
  let rightLetter = $state<string | null>(null);
  let method = $state<MethodChoice | null>(null);
  let confusedWith = $state('');
  let mistake = $state<MistakeTag | null>(null);
  let saving = $state(false);
  let startedAt = Date.now();
  let questionAt = $state(Date.now());
  let now = $state(Date.now());
  let loaded = $state(false);
  /** Every saved question and skill, including levels left out of this block, to find copies of a question you fix. */
  let everything = $state.raw<PracticeCollection | null>(null);
  let editing = $state(false);
  let flagging = $state(false);
  /** A planner block ("45m"): questions keep coming until the time is up, however many that is. 0 means a set list. */
  let timeLimit = $state(0);
  /** Builds more questions for a timed block. */
  let more: ((minutes: number) => MixItem[]) | null = null;
  let timeUpEnded = $state(false);

  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(t);
  });

  async function start() {
    // Only the textbook levels you chose (Foundation, Mastery, Complex) come up.
    const all = await loadPractice();
    everything = all;
    // Test prep for an Extension test uses the Extension questions unless the plan says otherwise.
    const planFor = parts[0] === 'plan' ? all.plans.find((p) => p.id === parts[1]) : undefined;
    const choice = planFor ? planCourseChoice(planFor, all.settings.courseChoice) : all.settings.courseChoice;
    const d = withCourse(withLevels(all, all.settings.levels), choice);
    data = d;
    scheduler = makeSkillScheduler(d.settings);
    // The planner can ask for a set length, as a last part like "45m".
    // Or a set number of questions, like "12q", picked before starting.
    const last = parts[parts.length - 1] ?? '';
    const asked = /^\d+m$/.test(last) ? Number(last.slice(0, -1)) : 0;
    const count = /^\d+q$/.test(last) ? Number(last.slice(0, -1)) : 0;
    // Room for that many questions at the longest (a 25 mark question), then cut to the number asked for.
    // A timed block gets a few rounds' worth, and more are added if you get through them.
    const minutes = count ? count * 40 : asked ? asked * 2 : d.settings.problemMinutes;
    timeLimit = asked * 60_000;
    const [kind, ...rest] = asked || count ? parts.slice(0, -1) : parts;
    if (kind === 'plan') {
      const plan = d.plans.find((p) => p.id === rest[0]);
      if (plan) {
        planId = plan.id;
        title = plan.name;
        more = (m) => buildTestPrep(d, plan, m);
      }
    } else if (kind === 'task') {
      const task = await getTask(rest[0]);
      title = task?.title ?? 'Homework';
      if (task) more = (m) => buildHomeworkSet(d, taskSkillIds(task), task.created, m);
    } else if (kind === 'skills') {
      // Skills picked for a calendar block, as one comma list.
      const ids = (rest[0] ?? '').split(',').filter(Boolean);
      const names = ids.map((id) => d.skills.find((s) => s.id === id)?.name).filter(Boolean);
      title = names.length > 2 ? `${names.slice(0, 2).join(' + ')} + ${names.length - 2} more` : names.join(' + ') || 'Skills';
      more = (m) => buildPickedSet(d, ids, m);
    } else if (kind === 'skill') {
      const skill = d.skills.find((s) => s.id === rest[0]);
      title = skill?.name ?? 'Skill';
      more = (m) => buildSkillSet(d, rest[0], m);
    } else {
      title = rest.map(shortSubject).join(' + ') + ' mix';
      more = (m) => buildDailyMix(d, { subjects: rest, minutes: m, dayEnd: d.dayEnd });
    }
    items = more ? more(minutes) : [];
    if (count) items = items.slice(0, count);
    if (!timeLimit) more = null;
    loaded = true;
    startedAt = questionAt = Date.now();
  }
  start();

  const current = $derived(items[index]);
  const finished = $derived(loaded && (index >= items.length || timeUpEnded));
  const timeLeft = $derived(timeLimit ? Math.max(0, timeLimit - Math.max(0, now - startedAt)) : 0);
  const timeUp = $derived(!!timeLimit && timeLeft === 0);
  const plannedMinutes = $derived(Math.round(items.reduce((m, i) => m + costMinutes(i.problem, i.skill.subject), 0)));
  const elapsed = $derived(Math.max(0, now - startedAt));
  const onQuestion = $derived(Math.max(0, now - questionAt));
  const target = $derived(current ? workMinutes(current.problem, current.skill.subject) * 60_000 : 0);
  const style = $derived(practiceStyle(current?.skill.subject ?? ''));
  /** "method" unless every question was a Business Studies one. */
  const blockWord = $derived(items.length && items.every((i) => practiceStyle(i.skill.subject).methodWord === 'concept') ? 'concept' : 'method');
  const intervals = $derived(current && scheduler && revealed ? previewIntervals(scheduler, current.skill.fsrs) : null);
  const knownLetter = $derived(current?.problem.answerLetter ?? rightLetter);
  const otherSkills = $derived(
    data && current
      ? data.skills.filter((s) => s.subject === current.skill.subject && s.id !== current.skill.id).sort((a, b) => a.name.localeCompare(b.name))
      : [],
  );

  function clock(ms: number): string {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function reveal() {
    if (!current || revealed) return;
    revealed = true;
  }

  async function rate(rating: RatingValue) {
    if (!current || !revealed || !method || !scheduler || !data || saving) return;
    saving = true;
    const item = current;
    const at = Date.now();
    const before = item.skill;
    const after = rateSkill(scheduler, before, rating, at);
    const attempt = makeAttempt(
      {
        problemId: item.problem.id,
        skillId: before.id,
        at,
        rating,
        method,
        confusedWith: method !== 'yes' && confusedWith ? confusedWith : undefined,
        mistake: mistake ?? undefined,
        picked: picked ?? undefined,
        seconds: Math.round(Math.min(at - questionAt, 60 * 60_000) / 1000),
        planId,
      },
      before,
    );
    // The first time you say which letter was right, it is kept so next time the app can mark it.
    const problem = item.problem.mc && !item.problem.answerLetter && rightLetter ? { ...item.problem, answerLetter: rightLetter } : undefined;
    try {
      await recordAttempt(after, attempt, problem);
    } finally {
      saving = false;
    }
    // Later questions from the same skill (test prep rounds) use its new schedule.
    items = items.map((it, i) => (i > index && it.skill.id === after.id ? { ...it, skill: after } : it));
    results = [...results, { rating, method }];
    next();
  }

  /** Timed block: once the time is up the block ends after the question you were on. Otherwise more questions come. */
  function topUp() {
    if (!timeLimit || !more) return;
    if (Date.now() - startedAt >= timeLimit) {
      timeUpEnded = true;
      return;
    }
    if (index < items.length - 1) return;
    // Questions not done yet this block first; once they run out, the same ones come round again.
    const seen = new Set(items.map((it) => it.problem.id));
    const fresh = more(Math.max(30, timeLimit / 60_000));
    const unseen = fresh.filter((it) => !seen.has(it.problem.id));
    items = [...items, ...(unseen.length ? unseen : fresh)];
  }

  function next() {
    index += 1;
    topUp();
    revealed = false;
    picked = null;
    rightLetter = null;
    method = null;
    confusedWith = '';
    mistake = null;
    questionAt = Date.now();
    window.scrollTo(0, 0);
  }

  function skip() {
    if (!current) return;
    // Move it to the end, in case you want to come back to it.
    const item = current;
    items = [...items.slice(0, index), ...items.slice(index + 1), item];
    topUp();
    revealed = false;
    picked = null;
    method = null;
    questionAt = Date.now();
  }

  /** A fixed question shows straight away, wherever it is in this block. */
  function edited(_saved: Problem, all: Problem[]) {
    const byId = new Map(all.map((p) => [p.id, p]));
    items = items.map((it) => (byId.has(it.problem.id) ? { ...it, problem: byId.get(it.problem.id)! } : it));
    if (everything) everything = { ...everything, problems: everything.problems.map((p) => byId.get(p.id) ?? p) };
  }

  function onKey(e: KeyboardEvent) {
    if (editing || flagging) return;
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (!current) return;
    if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      reveal();
    } else if (revealed && /^[yY]$/.test(e.key)) method = 'yes';
    else if (revealed && /^[pP]$/.test(e.key)) method = 'partly';
    else if (revealed && /^[nN]$/.test(e.key)) method = 'no';
    else if (revealed && method && /^[1-4]$/.test(e.key)) rate(Number(e.key) as RatingValue);
  }

  const ratingColour: Record<number, string> = { 1: 'var(--warn)', 2: 'var(--muted)', 3: 'var(--info)', 4: 'var(--good)' };
  const MISTAKES: { value: MistakeTag; label: string }[] = [
    { value: 'slip', label: 'Careless slip' },
    { value: 'content', label: "Didn't know the content" },
    { value: 'misread', label: 'Misread the question' },
    { value: 'time', label: 'Ran out of time' },
  ];
  const sourceName = { smartered: 'SmarterEd', atarnotes: 'ATAR Notes', snip: 'Snipped', typed: 'Typed', textbook: 'Textbook' } as const;

  const summary = $derived.by(() => {
    const n = results.length;
    const right = results.filter((r) => r.method === 'yes').length;
    return {
      n,
      again: results.filter((r) => r.rating === 1).length,
      methodRight: n ? Math.round((right / n) * 100) : 0,
      minutes: Math.round(elapsed / 60_000),
    };
  });
</script>

<svelte:window onkeydown={onKey} />

<div class="run">
  <header class="bar">
    <a class="back" href={href('practice')}>{finished ? '← Practice' : '← Pause block'}</a>
    <span class="title">{title}</span>
    {#if loaded && !finished && items.length}
      {#if timeLimit}
        <span class="mono time" class:muted={!timeUp} class:accent={timeUp}>{timeUp ? "Time's up: finish this one" : `${clock(timeLeft)} left`}</span>
        {#if results.length}<button class="btn small" onclick={() => (timeUpEnded = true)}>End block</button>{/if}
      {:else}
        <span class="mono muted time">{clock(elapsed)} of ~{plannedMinutes} min</span>
      {/if}
    {/if}
  </header>

  {#if loaded && items.length === 0}
    <main class="empty">
      <h1>Nothing to practise here</h1>
      <p class="muted">
        There are no questions in these skills yet, or none are switched on. Import a worksheet or tick Taught on a
        skill first.
      </p>
      <a class="btn primary" href={href('practice')}>Back to practice</a>
    </main>
  {:else if finished}
    <main class="empty">
      <div class="eyebrow accent">{timeUpEnded ? "Time's up" : 'Block done'}</div>
      <h1>{plural(summary.n, 'question')} in {summary.minutes} min</h1>
      <p class="muted">
        Right {blockWord} on {summary.methodRight}% of them{summary.again ? `, and ${summary.again} to come back to soon` : ''}.
        If that felt harder than doing one topic at a time, good: mixing is meant to feel that way, and it is what
        makes the {blockWord}s stick for the exam.
      </p>
      {#if summary.n > 0}<SessionTicked kind="practice" />{/if}
      <div class="actions">
        <a class="btn primary" href={href('practice')}>Back to practice</a>
        <a class="btn" href={href('today')}>Today</a>
      </div>
    </main>
  {:else if current}
    <div class="layout">
      <aside>
        <ol class="list">
          {#each timeLimit ? items.slice(0, index + 1) : items as it, i (i)}
            {@const r = results[i]}
            <li class="q" class:now={i === index} class:dim={i > index}>
              <span class="mono num">{i + 1}</span>
              <span class="grow">{i < index || (i === index && revealed) ? it.skill.name : '?'}</span>
              {#if r}
                <span class="mono small" style:color={ratingColour[r.rating]}>{RATINGS[r.rating - 1].label}</span>
              {:else if i === index}
                <span class="mono small accent">now</span>
              {/if}
            </li>
          {/each}
        </ol>
        <p class="muted small">The skills stay hidden until you reveal, so you have to work out which {blockWord} each question needs.</p>
      </aside>

      <main class="work">
        <div class="q-head">
          <h1>{timeLimit ? `Question ${index + 1}` : `Question ${index + 1} of ${items.length}`}</h1>
          <span class="mono muted small">
            <!-- A textbook label ("Ex 1.04 Q12") names the section, so it waits for the reveal like the skill name. -->
            {sourceName[current.problem.source]}{current.problem.label && (revealed || current.problem.source !== 'textbook') ? ` · ${current.problem.label}` : ''}
            · {current.problem.level ? LEVEL_NAMES[current.problem.level] : plural(current.problem.marks, 'mark')}
          </span>
          <button class="btn small edit" onclick={() => (editing = true)} title="Fix this question, then carry on from here">Edit question</button>
          <button class="btn small flag" class:flagged={!!current.problem.flag} onclick={() => (flagging = true)} title="Not captured properly? Flag it to fix later">
            {current.problem.flag ? '⚑ Flagged' : '⚑ Flag'}
          </button>
        </div>

        <ProblemView image={current.problem.questionImage} text={current.problem.questionText} alt="Question {index + 1}" />
        <div class="hint muted small">
          <span>{style.task}{current.problem.mc ? ', then pick your letter' : ''}.</span>
          <span class="mono timer" class:over={onQuestion > target}>{clock(onQuestion)} · aim {clock(target)}</span>
        </div>

        {#if current.problem.mc}
          <div class="letters" role="group" aria-label="Your answer">
            {#each ['A', 'B', 'C', 'D'] as l (l)}
              <button
                class="chip"
                class:on={picked === l}
                class:right={revealed && knownLetter === l}
                class:wrong={revealed && picked === l && knownLetter && knownLetter !== l}
                onclick={() => !revealed && (picked = l)}
                aria-pressed={picked === l}
              >
                {l}
              </button>
            {/each}
            {#if revealed && knownLetter && picked}
              <span class="verdict" class:good={picked === knownLetter}>{picked === knownLetter ? 'Right' : `Not quite, it was ${knownLetter}`}</span>
            {/if}
          </div>
        {/if}

        {#if !revealed}
          <div class="actions">
            <button class="btn primary" onclick={reveal}>Show {style.answerName.toLowerCase()}</button>
            <button class="btn" onclick={skip}>Skip for now</button>
            <span class="muted small keys">Space shows it</span>
          </div>
        {:else}
          <section class="solution">
            <div class="eyebrow accent">{style.answerName} · {current.skill.name}</div>
            {#if current.problem.solutionImage || current.problem.solutionText}
              <ProblemView image={current.problem.solutionImage} text={current.problem.solutionText} alt={style.answerName} />
            {:else}
              <p class="muted">No {style.answerName.toLowerCase()} saved for this one. Check your answer in the original source.</p>
            {/if}
          </section>

          <section class="mark panel">
            {#if current.problem.mc && !current.problem.answerLetter}
              <div class="line">
                <span class="label">Which letter was right?</span>
                {#each ['A', 'B', 'C', 'D'] as l (l)}
                  <button class="chip" class:on={rightLetter === l} onclick={() => (rightLetter = l)} aria-pressed={rightLetter === l}>{l}</button>
                {/each}
                <span class="muted small">Saved, so next time the app marks it.</span>
              </div>
            {/if}
            <div class="line">
              <span class="label">{style.methodQuestion}</span>
              {#each [['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']] as [value, label] (value)}
                <button class="chip" class:on={method === value} onclick={() => (method = value as MethodChoice)} aria-pressed={method === value}>{label}</button>
              {/each}
            </div>
            {#if method && method !== 'yes' && otherSkills.length}
              <label class="line">
                <span class="label small">Which skill did you mix it up with? (optional)</span>
                <select bind:value={confusedWith}>
                  <option value="">Not sure</option>
                  {#each otherSkills as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                </select>
              </label>
            {/if}
            <div class="line">
              <span class="label small">What went wrong? (optional)</span>
              {#each MISTAKES as m (m.value)}
                <button class="chip small" class:on={mistake === m.value} onclick={() => (mistake = mistake === m.value ? null : m.value)} aria-pressed={mistake === m.value}>{m.label}</button>
              {/each}
            </div>
            <div class="rates">
              {#each RATINGS as r (r.value)}
                <button class="rate" onclick={() => rate(r.value)} disabled={!method || saving} title={!method ? `Answer the ${style.methodWord} question first` : ''}>
                  {r.label}
                  <span>{intervals ? formatInterval(intervals[r.value]) : ''}</span>
                </button>
              {/each}
            </div>
            <p class="muted small keys">
              Again: wrong or stuck. Hard: right but slow or shaky. Good: right. Easy: right and quick.
              {#if !method}Tap the {style.methodWord} answer first (or press Y, P or N).{:else}Keys 1 to 4 work too.{/if}
            </p>
          </section>
        {/if}
      </main>
    </div>
  {/if}
</div>

{#if editing && current}
  <ProblemEditor
    problem={current.problem}
    copies={everything ? copiesOf(current.problem, everything.problems) : []}
    skillName={(id) => everything?.skills.find((s) => s.id === id)?.name ?? 'another skill'}
    answerName={style.answerName}
    onsaved={edited}
    onclose={() => (editing = false)}
  />
{/if}

{#if flagging && current}
  <FlagDialog problem={current.problem} onsaved={(p) => edited(p, [p])} onclose={() => (flagging = false)} />
{/if}

<style>
  .run {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 24px;
    padding: 14px 32px;
    border-bottom: 1px solid var(--line);
  }
  .back {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    text-decoration: none;
    font-size: 15px;
  }
  .title {
    font-weight: 700;
  }
  .time {
    margin-left: auto;
    font-size: 13px;
  }
  .layout {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 40px;
    width: 100%;
    max-width: 1220px;
    margin: 0 auto;
    padding: 32px 32px 56px;
  }
  aside {
    flex: 1 1 220px;
    max-width: 280px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .q {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 14px;
    border-radius: var(--radius);
    font-size: 15px;
  }
  .q.now {
    background: var(--surface-2);
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 700;
  }
  .q.dim {
    color: var(--muted);
  }
  .num {
    width: 18px;
    color: var(--muted);
  }
  .q.now .num,
  .accent {
    color: var(--accent);
  }
  .grow {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .small {
    font-size: 13px;
  }
  aside p {
    margin: 0;
    line-height: 1.5;
  }
  .work {
    flex: 999 1 560px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .q-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }
  .q-head h1 {
    margin-right: auto;
  }
  .flag.flagged {
    color: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 55%, transparent);
  }
  h1 {
    font-size: 28px;
  }
  .hint {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    margin-top: -8px;
  }
  .timer {
    opacity: 0.7;
  }
  .timer.over {
    color: var(--accent);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  .keys {
    margin: 0;
  }
  .solution {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .mark {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 22px 24px;
    border-radius: 16px;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .line select {
    width: auto;
    min-width: 240px;
  }
  .label {
    font-weight: 700;
    margin-right: 8px;
  }
  .label.small {
    font-weight: 400;
    color: var(--muted);
  }
  .letters {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .chip {
    min-height: 46px;
    min-width: 46px;
    padding: 0 20px;
    border: 1px solid var(--line-strong);
    border-radius: 23px;
    background: var(--surface);
    color: var(--text);
    font: 700 15px var(--font);
    cursor: pointer;
  }
  .chip.small {
    min-height: 38px;
    padding: 0 14px;
    font-weight: 400;
    font-size: 14px;
  }
  .chip.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--bg);
  }
  .chip.right {
    box-shadow: 0 0 0 2px var(--good);
  }
  .chip.wrong {
    background: var(--warn);
    border-color: var(--warn);
  }
  .verdict {
    color: var(--warn);
    font-weight: 700;
  }
  .verdict.good {
    color: var(--good);
  }
  .rates {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .rate {
    flex: 1 1 110px;
    min-height: 60px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border: 1px solid var(--line-strong);
    border-radius: 14px;
    background: var(--surface);
    color: var(--text);
    font: 700 16px var(--font);
    cursor: pointer;
  }
  .rate:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }
  .rate:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .rate span {
    font: 400 12px var(--mono);
    color: var(--muted);
  }
  .empty {
    max-width: 640px;
    margin: 0 auto;
    padding: 64px 24px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .empty p {
    margin: 0;
    font-size: 17px;
  }
  @media (max-width: 640px) {
    .bar {
      padding: 8px 16px;
    }
    .layout {
      padding: 20px 16px 48px;
      gap: 24px;
    }
    aside {
      max-width: none;
      order: 2;
    }
  }
</style>
