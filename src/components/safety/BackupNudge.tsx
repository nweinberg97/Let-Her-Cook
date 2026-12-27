import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useLibrary } from '../../lib/storage/LibraryContext';
import { storageErrorMessage } from '../../lib/storage/repository';
import { backupNow, changesSinceBackup, formatBytes, isSnoozed, snooze } from '../../lib/safety';
import { isIOSDevice } from '../../lib/safety';
import { isNativeApp } from '../../lib/native';
import { WallaHeadMark } from '../ui/Wordmark';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';

const SNOOZE_KEY = 'backup';

/** Pages where a nudge would get in the way of what you're doing. */
const QUIET = [/^\/add/, /\/edit$/, /\/cook$/, /^\/data$/, /^\/walla$/];

/**
 * "Back up today?" — shown when recipes changed since the last backup, at
 * most once a day. One tap saves a single file with everything in it, so
 * only the newest backup ever needs keeping.
 */
export function BackupNudge() {
  const { repo, recipes, collections, preferences, status } = useLibrary();
  const toast = useToast();
  const { pathname } = useLocation();
  const [hidden, setHidden] = useState(() => isSnoozed(SNOOZE_KEY));
  const [busy, setBusy] = useState(false);

  const changes = changesSinceBackup(recipes, collections, preferences.lastBackupAt);
  if (status !== 'ready' || hidden || changes === 0 || QUIET.some((r) => r.test(pathname))) return null;

  const first = !preferences.lastBackupAt;
  const what = `${changes} ${changes === 1 ? 'recipe' : 'recipes'}`;

  const save = async () => {
    setBusy(true);
    try {
      const r = await backupNow(repo);
      const where = isNativeApp ? '' : isIOSDevice ? ' It’s in your Files app, under Downloads.' : ' It’s in your Downloads folder.';
      toast.success(`Backed up ${r.recipes} recipes (${formatBytes(r.bytes)}).${where} You only need to keep the newest one.`);
      snooze(SNOOZE_KEY);
      setHidden(true);
    } catch (err) {
      toast.error(`We couldn’t save the backup. ${storageErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const later = () => {
    snooze(SNOOZE_KEY);
    setHidden(true);
  };

  return (
    <aside className="nudge" aria-labelledby="nudge-title">
      <WallaHeadMark size={44} />
      <div className="nudge__text">
        <p id="nudge-title" className="nudge__title">
          {first ? 'Want to save a backup today?' : 'Back up today?'}
        </p>
        <p className="nudge__body">
          {first
            ? `Your recipes only live on this device. One tap saves a copy of all ${what}.`
            : `You’ve added or changed ${what} since your last backup.`}
        </p>
      </div>
      <div className="nudge__actions">
        <Button variant="primary" size="sm" icon={<Download size={16} />} onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Back up'}
        </Button>
        <Button variant="ghost" size="sm" onClick={later} disabled={busy}>
          Not today
        </Button>
      </div>
    </aside>
  );
}
