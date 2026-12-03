import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { colours, loadColours, missColour, resetColours, setColour, subjectColour, typeColour } from '../src/lib/colours.svelte';
import { DB_NAME, getSettings, resetDbConnection } from '../src/lib/db';

describe('your own colours', () => {
  beforeEach(async () => {
    await resetDbConnection();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
    await loadColours();
  });

  it('uses the defaults until you pick one', () => {
    expect(typeColour('practice')).toBe('#7fd1a3');
    expect(subjectColour('Chemistry')).toBe('#7fd1a3');
    expect(subjectColour(undefined)).toBe('#8a8f99');
    expect(missColour('busy')).toBe('#7cb7ff');
    expect(missColour('Soccer', 1)).toBe('#8bd3a8');
  });

  it('saves a colour, loads it back, and resets it', async () => {
    await setColour('types', 'apply', '#FF0000');
    await setColour('subjects', 'Chemistry', '#00ff00');
    await setColour('misses', 'Soccer', '#0000ff');
    expect(typeColour('apply')).toBe('#ff0000');
    expect((await getSettings()).colours).toEqual({ types: { apply: '#ff0000' }, subjects: { Chemistry: '#00ff00' }, misses: { Soccer: '#0000ff' } });
    colours.types = {};
    await loadColours();
    expect(typeColour('apply')).toBe('#ff0000');
    await setColour('types', 'apply', null);
    expect(typeColour('apply')).toBe('#7fb2ff');
    await setColour('subjects', 'Chemistry', 'not a colour');
    expect(subjectColour('Chemistry')).toBe('#7fd1a3');
    await setColour('misses', 'busy', '#123456');
    await resetColours();
    expect(missColour('busy')).toBe('#7cb7ff');
    expect((await getSettings()).colours).toBeUndefined();
  });
});
