// Installable app: registers the service worker (keeps every game file on the PC after the first
// load), shows the "Install on this PC" button when the browser offers it, and reports cache progress.
const $ = (id: string) => document.getElementById(id) as HTMLElement | null;
let deferred: any = null;

function status(t: string, cls = '') { const s = $('appStatus'); if (s) { s.textContent = t; s.className = cls; } }
const mb = (b: number) => (b / 1048576).toFixed(0);

export function initApp() {
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; const b = $('installBtn'); if (b) b.hidden = false; });
  addEventListener('appinstalled', () => { deferred = null; const b = $('installBtn'); if (b) b.hidden = true; status('Installed ✓ · open it from the Start menu', 'ok'); });
  const btn = $('installBtn');
  if (btn) btn.onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null; btn.hidden = true; };

  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.addEventListener('message', e => {
    const d = e.data || {};
    if (d.type === 'fl01-cache' && d.fetched > 0) status(`Saving for offline… ${Math.round(100 * d.done / d.total)}% (${mb(d.done)} / ${mb(d.total)} MB)`);
    if (d.type === 'fl01-cached') status(d.fresh ? 'Saved on this PC ✓ · next launch loads from disk, works offline' : 'Update downloaded · it applies next time you open the game', 'ok');
  });
  navigator.serviceWorker.register('./sw.js').then(reg => {
    if (navigator.serviceWorker.controller) status(installed ? 'Running from this PC ✓ · works offline' : 'Saved on this PC ✓ · works offline', 'ok');
    // a new version waiting: it takes over on the next launch (never mid-session)
    reg.addEventListener('updatefound', () => status('Downloading an update…'));
  }).catch(() => { /* hosts that don't allow service workers: the game still runs online */ });
}
