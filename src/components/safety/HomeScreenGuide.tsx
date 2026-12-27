import { useState, type ReactNode } from 'react';
import { Download, Ellipsis, MonitorDown, Share, ShieldCheck, Smartphone, SquarePlus, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLibrary } from '../../lib/storage/LibraryContext';
import { storageErrorMessage } from '../../lib/storage/repository';
import {
  backupNow,
  formatBytes,
  iosBrowser,
  isIOSDevice,
  isMacSafari,
  isSnoozed,
  isStandalone,
  promptInstall,
  realRecipeCount,
  shouldSuggestHomeScreen,
  snooze,
  useCanInstall
} from '../../lib/safety';
import { isNativeApp } from '../../lib/native';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';

const SNOOZE_KEY = 'homescreen';
const isIPad = isIOSDevice && !/iPhone|iPod/.test(navigator.userAgent);
const DEVICE = isMacSafari ? 'Dock' : 'Home Screen';

/**
 * The card on the home page that explains why and opens the step-by-step guide.
 * `always` shows it even when snoozed (used on the Backup & privacy page).
 */
export function HomeScreenCard({ always = false }: { always?: boolean }) {
  const toast = useToast();
  const canInstall = useCanInstall();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(() => !always && isSnoozed(SNOOZE_KEY));
  const apple = shouldSuggestHomeScreen();

  if (isNativeApp || hidden || (!apple && !canInstall)) return null;

  const later = () => {
    snooze(SNOOZE_KEY, 7);
    setHidden(true);
  };

  if (!apple) {
    // Chrome, Edge, Android: the browser can install it in one tap.
    return (
      <aside className="homescreen-card" aria-labelledby="hs-title">
        <span className="homescreen-card__icon" aria-hidden="true">
          <MonitorDown size={26} />
        </span>
        <div className="homescreen-card__text">
          <p id="hs-title" className="homescreen-card__title">
            Install Let ’Em Cook as an app
          </p>
          <p>Open it like any other app, straight from your home screen or desktop — no app store needed.</p>
        </div>
        <div className="homescreen-card__actions">
          <Button
            variant="primary"
            size="sm"
            onClick={async () => {
              if (await promptInstall()) toast.success('Installed! Open Let ’Em Cook from your apps any time.');
            }}
          >
            Install
          </Button>
          {!always && (
            <Button variant="ghost" size="sm" onClick={later}>
              Later
            </Button>
          )}
        </div>
      </aside>
    );
  }

  return (
    <>
      <aside className="homescreen-card" aria-labelledby="hs-title">
        <span className="homescreen-card__icon" aria-hidden="true">
          <Smartphone size={26} />
        </span>
        <div className="homescreen-card__text">
          <p id="hs-title" className="homescreen-card__title">
            Add Let ’Em Cook to your {DEVICE}
          </p>
          <p>Safari can clear saved recipes after about a week away. As a {DEVICE} app, they stay put.</p>
        </div>
        <div className="homescreen-card__actions">
          <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
            Show me how
          </Button>
          {!always && (
            <Button variant="ghost" size="sm" onClick={later}>
              Later
            </Button>
          )}
        </div>
      </aside>
      <HomeScreenGuide open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function Step({ n, title, children }: { n: number; title: ReactNode; children?: ReactNode }) {
  return (
    <li className="hs-step">
      <span className="hs-step__n" aria-hidden="true">
        {n}
      </span>
      <div>
        <p className="hs-step__title">{title}</p>
        {children && <div className="hs-step__body">{children}</div>}
      </div>
    </li>
  );
}

const Key = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <span className="hs-key">
    <span aria-hidden="true">{icon}</span>
    {children}
  </span>
);

function shareStep(): { title: ReactNode; body: ReactNode } {
  if (isMacSafari) {
    return {
      title: (
        <>
          In the menu bar, choose <strong>File → Add to Dock…</strong>
        </>
      ),
      body: <p>Then click <strong>Add</strong>. Let ’Em Cook appears in your Dock and opens in its own window.</p>
    };
  }
  if (iosBrowser === 'chrome') {
    return {
      title: (
        <>
          Tap <Key icon={<Share size={16} />}>Share</Key> next to the address bar
        </>
      ),
      body: null
    };
  }
  if (iosBrowser === 'safari') {
    return {
      title: (
        <>
          Tap <Key icon={<Share size={16} />}>Share</Key>
          {isIPad ? ' at the top of the screen' : ' in Safari’s toolbar'}
        </>
      ),
      body: (
        <p>
          Don’t see it? Tap <Key icon={<Ellipsis size={16} />}>More</Key> first, then <strong>Share</strong>.
        </p>
      )
    };
  }
  return {
    title: (
      <>
        Open your browser’s menu and tap <Key icon={<Share size={16} />}>Share</Key>
      </>
    ),
    body: null
  };
}

/** Step-by-step: save a backup (if needed), add to Home Screen, then restore inside it. */
export function HomeScreenGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { repo, recipes } = useLibrary();
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const count = realRecipeCount(recipes);
  const needsMove = count > 0;
  const share = shareStep();
  let n = 0;

  const save = async () => {
    setBusy(true);
    try {
      const r = await backupNow(repo);
      setSaved(true);
      toast.success(`Backup saved (${formatBytes(r.bytes)}). ${isIOSDevice ? 'It’s in Files → Downloads.' : 'It’s in your Downloads.'}`);
    } catch (err) {
      toast.error(`We couldn’t save the backup. ${storageErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Add Let ’Em Cook to your ${DEVICE}`}
      description={<p>Takes about a minute. Your {DEVICE} app keeps its own shelf of recipes that Safari won’t clear.</p>}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <ol className="hs-steps">
        {needsMove && (
          <Step n={++n} title="Save a backup of your recipes">
            <p>
              The {DEVICE} app starts with an empty shelf, so bring your {count} {count === 1 ? 'recipe' : 'recipes'} along.
            </p>
            <Button variant={saved ? 'secondary' : 'primary'} size="sm" icon={saved ? <ShieldCheck size={16} /> : <Download size={16} />} onClick={save} disabled={busy}>
              {saved ? 'Saved — save again' : busy ? 'Saving…' : 'Save backup'}
            </Button>
          </Step>
        )}
        <Step n={++n} title={share.title}>
          {share.body}
        </Step>
        {!isMacSafari && (
          <Step
            n={++n}
            title={
              <>
                Tap <Key icon={<SquarePlus size={16} />}>Add to Home Screen</Key>
              </>
            }
          >
            <p>You may need to scroll down the list, or tap <strong>View More</strong>, to find it.</p>
          </Step>
        )}
        {!isMacSafari && (
          <Step n={++n} title={<>Keep “Open as Web App” on, then tap <strong>Add</strong></>}>
            <p>Walla’s orange icon lands on your {DEVICE}.</p>
          </Step>
        )}
        <Step n={++n} title={`Open Let ’Em Cook from your ${DEVICE}`}>
          {needsMove ? (
            <p>
              Tap <strong>Restore a backup</strong>, pick the file you just saved, and your recipes move in. From then on, always open it from the {DEVICE}.
            </p>
          ) : (
            <p>From now on, open it from there instead of the browser — that’s where your recipes will live.</p>
          )}
        </Step>
      </ol>
    </Dialog>
  );
}

/**
 * In the Home Screen app, an empty library most likely means the recipes are
 * still in Safari: point straight at restore.
 */
export function RestoreHereCard() {
  if (isNativeApp || !isStandalone()) return null;
  return (
    <aside className="homescreen-card homescreen-card--restore" aria-labelledby="rh-title">
      <span className="homescreen-card__icon" aria-hidden="true">
        <Upload size={26} />
      </span>
      <div className="homescreen-card__text">
        <p id="rh-title" className="homescreen-card__title">
          Moving in from Safari?
        </p>
        <p>Restore the backup you saved and all your recipes will be right here.</p>
      </div>
      <div className="homescreen-card__actions">
        <Link to="/data" className="btn btn--primary btn--sm">
          <span className="btn__label">Restore a backup</span>
        </Link>
      </div>
    </aside>
  );
}
