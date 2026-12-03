<script lang="ts">
  import { activeSubjects } from '../lib/subjects.svelte';
  import ProblemView from '../components/ProblemView.svelte';
  import ProblemEditor from '../components/ProblemEditor.svelte';
  import FlagDialog from '../components/FlagDialog.svelte';
  import { copiesOf } from '../lib/practice/edit';
  import { practiceStyle } from '../lib/practice/subjects';
  import LevelBadge from '../components/LevelBadge.svelte';
  import LevelFilter from '../components/LevelFilter.svelte';
  import CourseFilter from '../components/CourseFilter.svelte';
  import QuestionCount, { countPart, savedCount } from '../components/QuestionCount.svelte';
  import { COURSE_SHORT, courseOf, isExtensionWork, mixesCourses, subjectCourse } from '../lib/practice/course';
  import { levelChosen } from '../lib/practice/mix';
  import { deleteProblem, deleteSkill, mergeSkill, moveProblems, saveProblem, saveSkill } from '../lib/db';
  import { loadPractice, relativeDay, type PracticeCollection } from '../lib/practice/load';
  import { newSkill } from '../lib/practice/mix';
  import { plural } from '../lib/load';
  import { go, href } from '../lib/router.svelte';
  import { type Problem, type Skill } from '../lib/types';

  let { id }: { id: string } = $props();

  let data = $state.raw<PracticeCollection | null>(null);
  let name = $state('');
  let dotPoint = $state('');
  let topic = $state('');
  let subjectIn = $state('');
  let mergeInto = $state('');
  let selected = $state<string[]>([]);
  let subName = $state('');
  let moveTo = $state('');
  let open = $state<string | null>(null);
  let saved = $state(false);
  /** The question open in the editor. */
  let editing = $state.raw<Problem | null>(null);
  let flagging = $state.raw<Problem | null>(null);
  let count = $state(savedCount());

  async function load() {
    data = await loadPractice();
    const s = data.skills.find((x) => x.id === id);
    name = s?.name ?? '';
    dotPoint = s?.dotPoint ?? '';
    topic = s?.topic ?? '';
    subjectIn = s?.subject ?? '';
  }
  load();

  const skill = $derived(data?.skills.find((s) => s.id === id));
  const parent = $derived(skill?.parentId ? data?.skills.find((s) => s.id === skill.parentId) : undefined);
  const children = $derived(data?.skills.filter((s) => s.parentId === id) ?? []);
  const allProblems = $derived(data?.problems.filter((p) => p.skillId === id) ?? []);
  /** Only the textbook levels you practise are listed (and come up when you practise this skill). */
  const mixes = $derived(mixesCourses(skill?.subject ?? ''));
  const courseChoice = $derived(mixes ? data?.settings.courseChoice : undefined);
  const extCount = $derived(allProblems.filter((p) => isExtensionWork(p, skill?.subject ?? '')).length);
  const problems = $derived(
    allProblems.filter(
      (p) => levelChosen(p, data?.settings.levels) && (!courseChoice || isExtensionWork(p, skill?.subject ?? '') === (courseChoice === 'extension')),
    ),
  );
  const hidden = $derived(allProblems.length - problems.length);
  // Same subject first, so the skill you want is near the top of the list.
  const targets = $derived(
    (data?.skills.filter((s) => s.id !== id) ?? []).sort(
      (a, b) =>
        Number(b.subject === skill?.subject) - Number(a.subject === skill?.subject) ||
        a.subject.localeCompare(b.subject) ||
        a.name.localeCompare(b.name),
    ),
  );
  const attempts = $derived(data?.attempts.filter((a) => a.skillId === id) ?? []);
  // Some questions easy and some forgotten suggests the worksheet covers more than one method.
  const mixedResults = $derived.by(() => {
    const recent = attempts.filter((a) => Date.now() - a.at < 60 * 86_400_000);
    const again = new Set(recent.filter((a) => a.rating === 1).map((a) => a.problemId));
    const good = new Set(recent.filter((a) => a.rating >= 3).map((a) => a.problemId));
    return recent.length >= 4 && again.size >= 2 && good.size >= 2;
  });

  function status(s: Skill): string {
    if (!s.on) return 'Not in the mix until you tick Taught.';
    if (s.fsrs.state === 0) return 'New: comes up in your next mix.';
    if (s.fsrs.due <= data!.dayEnd) return `Due ${relativeDay(s.fsrs.due, data!.dayEnd)}.`;
    return `Comes back ${relativeDay(s.fsrs.due, data!.dayEnd)}.`;
  }

  async function saveDetails() {
    if (!skill || !name.trim()) return;
    const moved = subjectIn && subjectIn !== skill.subject;
    await saveSkill({ ...skill, name: name.trim(), dotPoint: dotPoint.trim() || undefined, topic: topic.trim(), subject: subjectIn || skill.subject });
    // Sub-skills follow their skill to the new subject and module.
    if (moved || topic.trim() !== skill.topic) for (const c of children) await saveSkill({ ...c, subject: subjectIn || c.subject, topic: topic.trim() });
    saved = true;
    setTimeout(() => (saved = false), 1500);
    await load();
  }

  async function toggleOn() {
    if (!skill) return;
    await saveSkill({ ...skill, on: !skill.on });
    await load();
  }

  async function split() {
    if (!skill || !selected.length || !subName.trim()) return;
    const sub = newSkill({ subject: skill.subject, name: subName.trim(), topic: skill.topic, code: skill.code, parentId: skill.id, on: skill.on });
    await saveSkill(sub);
    await moveProblems(selected, sub.id);
    selected = [];
    subName = '';
    await load();
  }

  async function moveSelected() {
    const target = data?.skills.find((s) => s.id === moveTo);
    if (!target || !selected.length) return;
    await moveProblems(selected, target.id);
    selected = [];
    moveTo = '';
    await load();
  }

  function targetName(s: Skill): string {
    const parentSkill = s.parentId ? data?.skills.find((x) => x.id === s.parentId) : undefined;
    return parentSkill ? `${parentSkill.name} / ${s.name}` : s.name;
  }

  async function mergeBack() {
    if (!skill || !parent) return;
    if (!confirm(`Move these questions back into "${parent.name}" and remove this sub-skill?`)) return;
    await moveProblems(
      allProblems.map((p) => p.id),
      parent.id,
    );
    await deleteSkill(skill.id);
    go('practice', 'skill', parent.id);
  }

  /** Skills this one could be merged into: same subject, not its own sub-skills. */
  const mergeTargets = $derived(
    (data?.skills.filter((s) => s.subject === skill?.subject && s.id !== id && s.parentId !== id) ?? []).sort(
      (a, b) => (a.topic || '').localeCompare(b.topic || '') || a.name.localeCompare(b.name),
    ),
  );
  /** Modules already used in this subject, to pick from. */
  const topics = $derived([...new Set((data?.skills ?? []).filter((s) => s.subject === (subjectIn || skill?.subject)).map((s) => s.topic).filter(Boolean))].sort());

  async function merge() {
    const target = data?.skills.find((s) => s.id === mergeInto);
    if (!skill || !target) return;
    if (!confirm(`Move all ${plural(allProblems.length, 'question')} and your attempts from "${skill.name}" into "${target.name}", then remove "${skill.name}"?`)) return;
    await mergeSkill(skill.id, target.id);
    go('practice', 'skill', target.id);
  }

  async function removeSkill() {
    if (!skill) return;
    const extra = children.length ? ` and its ${plural(children.length, 'sub-skill')}` : '';
    if (!confirm(`Delete "${skill.name}"${extra}, with ${plural(allProblems.length, 'question')} and your attempts? This cannot be undone.`)) return;
    await deleteSkill(skill.id);
    go('practice', 'skills');
  }

  async function removeProblem(p: Problem) {
    if (!confirm(`Delete question ${p.label || ''}?`)) return;
    await deleteProblem(p.id);
    await load();
  }

  async function setMarks(p: Problem, value: string) {
    const marks = Math.max(1, Math.min(20, Math.round(Number(value) || 1)));
    await saveProblem({ ...p, marks });
    await load();
  }
</script>

<main class="page wide">
  {#if data && !skill}
    <p>That skill no longer exists. <a href={href('practice', 'skills')}>Back to skills</a></p>
  {:else if data && skill}
    <section class="head">
      <div class="eyebrow">
        <a href={href('practice')}>Practice</a> / <a href={href('practice', 'skills', skill.subject)}>{skill.subject}</a>
        {#if parent}/ <a href={href('practice', 'skill', parent.id)}>{parent.name}</a>{/if}
      </div>
      <h1>{skill.name}</h1>
      <p class="muted">{skill.topic}{skill.topic ? ' · ' : ''}{plural(allProblems.length, 'question')} · {plural(attempts.length, 'attempt')}. {status(skill)}</p>
      {#if allProblems.some((p) => p.level)}
        <LevelFilter problems={allProblems} levels={data.settings.levels} onchange={load} />
      {/if}
      {#if mixes && extCount < allProblems.length}
        <CourseFilter choice={courseChoice} extension={extCount} advanced={allProblems.length - extCount} lower={subjectCourse(skill?.subject ?? '') === 'ext2' ? 'Ext 1 and Advanced' : 'Advanced'} onchange={load} />
      {/if}
      {#if hidden}<p class="muted small">{plural(hidden, 'question')} hidden by the filters. They stay saved and come back when you switch them back on.</p>{/if}
      <div class="actions">
        {#if problems.length}
          <a class="btn primary" href={href('practice', 'run', 'skill', skill.id, ...countPart(count))}>Practise this skill now</a>
          <QuestionCount bind:value={count} minutes={data.settings.problemMinutes} />
        {/if}
        <button class="btn" onclick={toggleOn}>{skill.on ? 'Mark as not taught yet' : 'Mark as taught'}</button>
      </div>
    </section>

    {#if mixedResults && !skill.parentId}
      <div class="notice">
        Some questions here feel easy and others keep catching you out. That usually means this worksheet covers more
        than one method. Tick the questions that use one method below and make them a sub-skill, so each method gets
        its own schedule.
      </div>
    {/if}

    <section class="panel details">
      <label class="field">Name<input type="text" bind:value={name} /></label>
      <label class="field">
        Module or topic
        <input type="text" bind:value={topic} list="topics-{id}" placeholder="e.g. Module 5: Equilibrium and acid reactions" />
        <datalist id="topics-{id}">{#each topics as t (t)}<option value={t}></option>{/each}</datalist>
      </label>
      <label class="field">
        Subject
        <select bind:value={subjectIn}>
          {#each activeSubjects() as sub (sub)}<option value={sub}>{sub}</option>{/each}
        </select>
      </label>
      <label class="field">Syllabus dot point (optional)<input type="text" bind:value={dotPoint} placeholder="e.g. ME-F2.1" /></label>
      <div class="save">
        <button class="btn small" onclick={saveDetails}>Save</button>
        {#if saved}<span class="muted small">Saved</span>{/if}
      </div>
    </section>

    {#if children.length}
      <section>
        <h2>Sub-skills</h2>
        {#each children as c (c.id)}
          <div class="row">
            <a href={href('practice', 'skill', c.id)}>{c.name}</a>
            <span class="mono muted small">{plural(data.problems.filter((p) => p.skillId === c.id).length, 'question')}</span>
          </div>
        {/each}
      </section>
    {/if}

    <section>
      <div class="section-head">
        <h2>Questions</h2>
        <span class="muted small">
          Tick questions to move them to another skill{skill.parentId ? '' : ' or split them into a sub-skill'}.
        </span>
      </div>
      {#if selected.length}
        <div class="split panel">
          <span>{plural(selected.length, 'question')} ticked.</span>
          <button class="btn small" onclick={() => (selected = [])}>Clear</button>
          <div class="split-row">
            <label class="sr-only" for="move-to">Move to skill</label>
            <select id="move-to" bind:value={moveTo}>
              <option value="">Move to another skill...</option>
              {#each targets as t (t.id)}
                <option value={t.id}>{t.subject === skill.subject ? '' : `${t.subject}: `}{targetName(t)}</option>
              {/each}
            </select>
            <button class="btn small primary" onclick={moveSelected} disabled={!moveTo}>Move</button>
          </div>
          {#if !skill.parentId}
            <div class="split-row">
              <input type="text" bind:value={subName} placeholder="Or make a sub-skill, e.g. Absolute value graphs" />
              <button class="btn small primary" onclick={split} disabled={!subName.trim()}>Make sub-skill</button>
            </div>
          {/if}
        </div>
      {/if}
      <div class="grid">
        {#each problems as p (p.id)}
          <article class="q">
            <div class="q-head">
              <label class="tick">
                <input type="checkbox" value={p.id} bind:group={selected} />
                <span class="sr-only">Tick {p.label}</span>
              </label>
              <span class="mono small nowrap">{p.label || 'Question'}</span>
              {#if mixes && courseOf(p, skill?.subject ?? '')}<span class="course-tag small {courseOf(p, skill?.subject ?? '')}">{COURSE_SHORT[courseOf(p, skill?.subject ?? '')!]}</span>{/if}
              {#if p.flag}<span class="flag-tag small" title={p.flag.note || 'Flagged to fix'}>⚑ flagged</span>{/if}
              <span class="mono muted small grow">
                {#if p.level}<LevelBadge level={p.level} />{/if}
                {p.mc ? 'MC' : ''}{p.mc && p.answerLetter ? ' ' + p.answerLetter : ''}
              </span>
              <label class="marks mono small">
                <input type="number" min="1" max="20" value={p.marks} onchange={(e) => setMarks(p, e.currentTarget.value)} />
                marks
              </label>
            </div>
            <div
              class="open"
              role="button"
              tabindex="0"
              title="Open to edit"
              onclick={() => (editing = p)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  editing = p;
                }
              }}
            >
              <ProblemView image={p.questionImage} text={p.questionText} alt="Question {p.label}" small />
            </div>
            <div class="q-actions">
              {#if p.solutionImage || p.solutionText}
                <button class="btn small" onclick={() => (open = open === p.id ? null : p.id)}>
                  {open === p.id ? 'Hide solution' : 'Show solution'}
                </button>
              {:else}
                <span class="muted small">No answer saved</span>
              {/if}
              <span class="q-buttons">
                <button class="btn small" onclick={() => (editing = p)}>Edit</button>
                <button class="btn small" onclick={() => (flagging = p)}>{p.flag ? 'Flagged' : 'Flag'}</button>
                <button class="btn small danger" onclick={() => removeProblem(p)}>Delete</button>
              </span>
            </div>
            {#if open === p.id && (p.solutionImage || p.solutionText)}
              <ProblemView image={p.solutionImage} text={p.solutionText} alt="Solution {p.label}" small />
            {/if}
          </article>
        {/each}
      </div>
    </section>

    <section class="danger-zone">
      {#if parent}
        <button class="btn" onclick={mergeBack}>Merge back into {parent.name}</button>
      {/if}
      {#if mergeTargets.length}
        <span class="merge">
          <label class="sr-only" for="merge-{id}">Merge into</label>
          <select id="merge-{id}" bind:value={mergeInto}>
            <option value="">Merge into another skill...</option>
            {#each mergeTargets as t (t.id)}<option value={t.id}>{t.topic ? `${t.topic} · ` : ''}{t.name}</option>{/each}
          </select>
          <button class="btn" onclick={merge} disabled={!mergeInto}>Merge</button>
        </span>
      {/if}
      <button class="btn danger" onclick={removeSkill}>Delete skill</button>
    </section>
  {/if}
</main>

{#if editing && data}
  <ProblemEditor
    problem={editing}
    copies={copiesOf(editing, data.problems)}
    skillName={(sid) => data?.skills.find((s) => s.id === sid)?.name ?? 'another skill'}
    answerName={practiceStyle(skill?.subject ?? '').answerName}
    onsaved={() => load()}
    onclose={() => (editing = null)}
  />
{/if}

{#if flagging}
  <FlagDialog problem={flagging} onsaved={() => load()} onclose={() => (flagging = null)} />
{/if}

<style>
  .course-tag {
    padding: 0 6px;
    border-radius: 6px;
    border: 1px solid var(--line-strong);
    color: var(--muted);
    white-space: nowrap;
  }
  .course-tag.ext1,
  .course-tag.ext2 {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .flag-tag {
    color: var(--warn);
    white-space: nowrap;
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .head p {
    margin: 0;
  }
  .eyebrow a {
    color: inherit;
  }
  h1 {
    font-size: 36px;
  }
  h2 {
    font-size: 15px;
    font-weight: 700;
  }
  .actions,
  .danger-zone {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .details {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 14px;
    padding: 18px;
    align-items: end;
  }
  .save {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .section-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 12px;
  }
  .split {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    padding: 12px 14px;
    margin-bottom: 14px;
    position: sticky;
    top: 8px;
    z-index: 2;
  }
  .split-row {
    display: flex;
    flex: 1 1 100%;
    gap: 10px;
    align-items: center;
  }
  .split-row input,
  .split-row select {
    flex: 1 1 240px;
    width: auto;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 16px;
  }
  .q {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .q-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .grow {
    flex: 1;
  }
  .tick {
    display: inline-flex;
    min-width: 32px;
    min-height: 32px;
    align-items: center;
    justify-content: center;
  }
  .tick input {
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  .marks {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    color: var(--muted);
  }
  .marks input {
    width: 64px;
    min-height: 36px;
    padding: 4px 8px;
  }
  .q-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }
  .small {
    font-size: 13px;
  }
  .q-buttons {
    display: flex;
    gap: 8px;
  }
  .open {
    cursor: pointer;
    border-radius: var(--radius);
  }
  .open:hover,
  .open:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .nowrap {
    white-space: nowrap;
  }
  .merge {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }
  .merge select {
    width: auto;
    max-width: 340px;
  }
</style>
