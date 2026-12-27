import { useEffect, useState } from 'react';
import type { Collection, Recipe } from '../types/recipe';
import type { RecipeRepository } from './storage/repository';
import { backupFileName } from './storage/backup';
import { downloadFile } from './export/download';
import { isNativeApp } from './native';

/**
 * Keeping recipes safe on a device with no server:
 *  - a gentle "back up today?" nudge when something changed since the last backup
 *  - a guide to Add to Home Screen (Safari deletes a site's storage after about
 *    a week of not visiting it; Home Screen web apps aren't subject to that)
 *  - asking the browser to protect our storage once there are real recipes
 */

// ───────────────────────── device detection ─────────────────────────

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';

/** iPhone / iPad (iPadOS reports itself as a Mac with a touch screen). */
export const isIOSDevice =
  /iPhone|iPad|iPod/.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Safari on a Mac, which has the same 7-day rule and supports File → Add to Dock. */
export const isMacSafari = !isIOSDevice && /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua);

/** Which browser on iPhone, so the steps can name the right button. */
export const iosBrowser: 'safari' | 'chrome' | 'firefox' | 'other' = /CriOS/.test(ua) ? 'chrome' : /FxiOS/.test(ua) ? 'firefox' : /EdgiOS|OPiOS/.test(ua) ? 'other' : 'safari';

/** True when opened from the Home Screen / Dock / as an installed app. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  try {
    return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches;
  } catch {
    return nav.standalone === true;
  }
}

/** Should we suggest adding to the Home Screen / Dock? */
export function shouldSuggestHomeScreen(): boolean {
  return !isNativeApp && !isStandalone() && (isIOSDevice || isMacSafari);
}

// ───────────────────────── Chrome / Android install prompt ─────────────────────────

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredInstall: InstallPromptEvent | null = null;
const installListeners = new Set<() => void>();

/** Call once at startup: Chrome fires this event early, before React renders. */
export function captureInstallPrompt(): void {
  if (typeof window === 'undefined' || isNativeApp) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e as InstallPromptEvent;
    installListeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferredInstall = null;
    installListeners.forEach((l) => l());
  });
}

/** Whether the browser offers a one-tap install (Chrome, Edge, Android). */
export function useCanInstall(): boolean {
  const [can, setCan] = useState(() => deferredInstall !== null);
  useEffect(() => {
    const l = () => setCan(deferredInstall !== null);
    installListeners.add(l);
    l();
    return () => {
      installListeners.delete(l);
    };
  }, []);
  return can;
}

export async function promptInstall(): Promise<boolean> {
  const e = deferredInstall;
  if (!e) return false;
  await e.prompt();
  const choice = await e.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
  deferredInstall = null;
  installListeners.forEach((l) => l());
  return choice.outcome === 'accepted';
}

// ───────────────────────── backups ─────────────────────────

/**
 * How many recipes and collections changed since the last backup. Demo
 * recipes don't count. Deletions aren't tracked, which is fine: a backup
 * that still contains a deleted recipe loses nothing.
 */
export function changesSinceBackup(recipes: Recipe[], collections: Collection[], lastBackupAt: string | undefined): number {
  const since = lastBackupAt ? Date.parse(lastBackupAt) : NaN;
  const changed = (updatedAt: string) => Number.isNaN(since) || Date.parse(updatedAt) > since;
  return recipes.filter((r) => !r.isSample && changed(r.updatedAt)).length + collections.filter((c) => changed(c.updatedAt)).length;
}

export function realRecipeCount(recipes: Recipe[]): number {
  return recipes.filter((r) => !r.isSample).length;
}

export function formatBytes(n: number): string {
  if (n > 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (n > 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Save one backup file with everything, and remember when. */
export async function backupNow(repo: RecipeRepository): Promise<{ recipes: number; collections: number; bytes: number }> {
  const backup = await repo.exportBackup();
  const text = JSON.stringify(backup, null, 2);
  await downloadFile(text, backupFileName());
  await repo.updatePreferences({ lastBackupAt: new Date().toISOString() });
  return { recipes: backup.recipes.length, collections: backup.collections.length, bytes: new Blob([text]).size };
}

// ───────────────────────── "not today" memory ─────────────────────────

const SNOOZE_PREFIX = 'lec-snooze:';

function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Hide something until `days` days from now (1 = until tomorrow). */
export function snooze(key: string, days = 1): void {
  const until = new Date();
  until.setDate(until.getDate() + days);
  try {
    localStorage.setItem(SNOOZE_PREFIX + key, today(until));
  } catch {
    /* storage blocked: the nudge simply comes back next visit */
  }
}

export function isSnoozed(key: string): boolean {
  try {
    const until = localStorage.getItem(SNOOZE_PREFIX + key);
    return !!until && today() < until;
  } catch {
    return false;
  }
}

// ───────────────────────── persistent storage ─────────────────────────

const PERSIST_ASKED = 'lec-persist-asked';

/**
 * Ask the browser to protect our storage from automatic clean-up. Done once
 * per device, after the first real recipe is saved, so a first-time visitor
 * isn't asked for anything. Chrome and Safari decide silently; Firefox may
 * show a one-time question.
 */
export async function protectStorageOnce(): Promise<void> {
  if (isNativeApp || typeof navigator === 'undefined' || !navigator.storage?.persist) return;
  try {
    if (await navigator.storage.persisted()) return;
    if (localStorage.getItem(PERSIST_ASKED) && !isStandalone()) return;
    localStorage.setItem(PERSIST_ASKED, '1');
  } catch {
    /* fall through and ask anyway */
  }
  await navigator.storage.persist().catch(() => false);
}
