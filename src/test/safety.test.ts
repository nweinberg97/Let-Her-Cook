import { describe, expect, it, beforeEach } from 'vitest';
import { changesSinceBackup, isSnoozed, realRecipeCount, snooze } from '../lib/safety';
import type { Collection, Recipe } from '../types/recipe';

const recipe = (id: string, updatedAt: string, isSample = false) => ({ id, updatedAt, isSample }) as unknown as Recipe;
const collection = (id: string, updatedAt: string) => ({ id, updatedAt }) as unknown as Collection;

describe('backup nudge', () => {
  it('counts everything when there has never been a backup, but not demo recipes', () => {
    const r = [recipe('a', '2026-12-01T00:00:00.000Z'), recipe('s', '2026-12-01T00:00:00.000Z', true)];
    expect(changesSinceBackup(r, [], undefined)).toBe(1);
    expect(realRecipeCount(r)).toBe(1);
  });

  it('counts only recipes and collections changed after the last backup', () => {
    const r = [recipe('old', '2026-12-01T00:00:00.000Z'), recipe('new', '2026-12-20T00:00:00.000Z')];
    const c = [collection('c', '2026-12-21T00:00:00.000Z')];
    expect(changesSinceBackup(r, c, '2026-12-10T00:00:00.000Z')).toBe(2);
    expect(changesSinceBackup(r, c, '2026-12-22T00:00:00.000Z')).toBe(0);
  });
});

describe('snooze', () => {
  beforeEach(() => localStorage.clear());
  it('hides until tomorrow, then comes back', () => {
    expect(isSnoozed('backup')).toBe(false);
    snooze('backup');
    expect(isSnoozed('backup')).toBe(true);
    localStorage.setItem('lec-snooze:backup', '2000-01-01');
    expect(isSnoozed('backup')).toBe(false);
  });
});
