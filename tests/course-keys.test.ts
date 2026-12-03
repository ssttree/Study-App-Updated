import { describe, expect, it } from 'vitest';
import { courseCounts, courseOf, importKey, isExtensionWork, withCourse } from '../src/lib/practice/course';
import type { Problem, Skill } from '../src/lib/types';

// Questions saved before the course was stored with them only have their key
// to go on, and saved keys start with the skill's id ("skillId|book:...").
const BOOK = 'Maths in Focus: Year 12 Mathematics Extension 1';
const SUBJECT = 'Maths Extension 1';
const saved = (skillId: string, section: string, n: number, label = ''): Problem => ({
  id: `${skillId}-${section}-${n}`,
  skillId,
  source: 'textbook',
  label,
  from: '',
  key: `${skillId}|book:${BOOK}:${section}:${n}`,
  marks: 2,
  mc: false,
  questionImage: '',
  order: 0,
  created: 0,
});

describe('course of questions imported before it was saved', () => {
  it('looks past the skill id at the front of the key', () => {
    expect(importKey('abc123|book:x:3.01:1')).toBe('book:x:3.01:1');
    expect(importKey('book:x:3.01:1')).toBe('book:x:3.01:1');
    expect(importKey('typed:|x| > 2')).toBe('typed:|x| > 2');
    expect(importKey('s1|typed:|x| > 2')).toBe('typed:|x| > 2');
  });

  it('keeps the Advanced exercises in chapter 3 out of Extension only', () => {
    for (const s of ['3.01', '3.03', '3.04']) expect(courseOf(saved('k', s, 2), SUBJECT)).toBe('adv');
    expect(courseOf(saved('k', '3.02', 7), SUBJECT)).toBe('adv');
    expect(courseOf(saved('k', '3.02', 8), SUBJECT)).toBe('ext1');
    for (const s of ['3.05', '3.06', '3.07']) expect(courseOf(saved('k', s, 2), SUBJECT)).toBe('ext1');
    expect(courseOf(saved('k', 'test3', 1), SUBJECT)).toBe('adv');
    expect(courseOf(saved('k', 'test3', 9), SUBJECT)).toBe('ext1');
    expect(courseOf(saved('k', 'challenge3', 1), SUBJECT)).toBe('adv');
    expect(courseOf(saved('k', 'challenge3', 2), SUBJECT)).toBe('ext1');
  });

  it('works for other chapters, practice sets and SmarterEd too', () => {
    expect(courseOf(saved('k', '4.01', 1), SUBJECT)).toBe('adv');
    expect(courseOf(saved('k', '4.08', 1), SUBJECT)).toBe('ext1');
    expect(courseOf(saved('k', '13.02', 1), SUBJECT)).toBe('adv');
    expect(courseOf(saved('k', 'practice1', 1, 'Practice set 1 Q1 (1.03)'), SUBJECT)).toBe('adv');
    expect(courseOf(saved('k', 'practice1', 3, 'Practice set 1 Q3 (3.06)'), SUBJECT)).toBe('ext1');
    const sm = (code: string): Problem => ({ ...saved('k', '1.01', 1), source: 'smartered', key: `k|smartered:Calculus, ${code} C3 2019 HSC 12a` });
    expect(courseOf(sm('ADV'), SUBJECT)).toBe('adv');
    expect(courseOf(sm('EXT1'), SUBJECT)).toBe('ext1');
  });

  it('drops the Advanced exercises from Extension only and counts them right', () => {
    const skills = [{ id: 'k31', subject: SUBJECT }, { id: 'k35', subject: SUBJECT }] as Skill[];
    const problems = [saved('k31', '3.01', 1), saved('k31', '3.01', 2), saved('k35', '3.05', 1)];
    const ext = withCourse({ skills, problems }, 'extension');
    expect(ext.problems.map((p) => p.skillId)).toEqual(['k35']);
    expect(withCourse({ skills, problems }, 'advanced').problems.map((p) => p.skillId)).toEqual(['k31', 'k31']);
    expect(courseCounts(problems, SUBJECT)).toEqual({ adv: 2, ext1: 1 });
    expect(isExtensionWork(saved('k31', '3.01', 1), SUBJECT)).toBe(false);
  });
});
