'use strict';

// Installs the offline service worker and keeps players on the latest version.
// Opening the game online always loads the latest files (see sw.js). When a new version is
// released while the game is open, it is applied automatically at the next safe moment:
// on the main menu, or when the player starts another game from the end screen. A run in
// progress is never interrupted; the Update button applies it straight away if wanted.
(() => {
  const updateButton = document.getElementById('update');
  const installButton = document.getElementById('install');
  const arenaElement = document.getElementById('arena');
  const continueButton = document.getElementById('continue');
  const autostartKey = 'devour-district-autostart';
  const updatedKey = 'devour-district-updated';
  const session = {
    get: (key) => { try { return sessionStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { sessionStorage.setItem(key, value); } catch { /* Not essential. */ } },
    remove: (key) => { try { sessionStorage.removeItem(key); } catch { /* Not essential. */ } },
  };
  let installPrompt = null;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installButton.hidden = true;
  });
  installButton.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installButton.hidden = true;
  });

  // After an automatic update, say so briefly.
  if (session.get(updatedKey)) {
    session.remove(updatedKey);
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.textContent = 'Updated to the latest version';
    document.body.append(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;

  const state = () => arenaElement.dataset.state;
  // An update is only pending if a service worker already controlled this page; the very
  // first install takes control too, and that must not reload anything.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let pending = false;
  let reloading = false;

  function reload(autostart) {
    if (reloading) return;
    reloading = true;
    if (autostart) session.set(autostartKey, autostart);
    session.set(updatedKey, '1');
    location.reload();
  }

  function applyWhenSafe() {
    if (!pending || reloading) return;
    if (state() === 'ready') {
      reload();
      return;
    }
    updateButton.hidden = false;
  }

  function markPending() {
    if (!hadController) return;
    pending = true;
    applyWhenSafe();
  }

  updateButton.addEventListener('click', () => {
    const current = state();
    if (current === 'playing' || current === 'paused') {
      if (!confirm('Updating now ends this run. Update now?')) return;
    } else if (current === 'finished' && !document.getElementById('post-score').hidden) {
      if (!confirm('Your score isn’t posted yet. Update anyway?')) return;
    }
    reload();
  });

  // "Play again" (button or R) with an update pending: reload into the new version and
  // start the next game right away.
  const restartWithUpdate = (event) => {
    if (!pending || state() !== 'finished') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    reload(document.getElementById('clock').hidden ? 'timeless' : 'timed');
  };
  continueButton.addEventListener('click', restartWithUpdate, true);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyR' && !event.repeat && !(event.target instanceof HTMLInputElement)) restartWithUpdate(event);
  }, true);

  // A new service worker takes over by itself (sw.js calls skipWaiting).
  navigator.serviceWorker.addEventListener('controllerchange', markPending);

  window.addEventListener('load', async () => {
    let registration;
    try {
      registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    } catch {
      return;
    }
    // A worker left waiting by an older version of this script is told to take over.
    registration.waiting?.postMessage('skip-waiting');
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') worker.postMessage('skip-waiting');
      });
    });
    const check = () => registration.update().catch(() => {});
    setInterval(check, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
      else if (state() === 'ready') applyWhenSafe();
    });
    window.addEventListener('online', check);
    // Check on every return to the main menu, and apply anything pending there.
    new MutationObserver(() => {
      if (state() === 'ready') check();
      applyWhenSafe();
    }).observe(arenaElement, { attributeFilter: ['data-state'] });
  });
})();
