'use strict';

// Installs the offline service worker and offers new versions to the player.
// A waiting update is applied by itself whenever the player is on the main menu,
// and the Update button applies it at any time.
(() => {
  const updateButton = document.getElementById('update');
  const installButton = document.getElementById('install');
  const arenaElement = document.getElementById('arena');
  let installPrompt = null;
  let applying = false;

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

  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;

  const onMenu = () => arenaElement.dataset.state === 'ready';

  function apply(registration) {
    if (!registration.waiting || applying) return;
    applying = true;
    updateButton.textContent = 'Updating…';
    updateButton.disabled = true;
    registration.waiting.postMessage('skip-waiting');
  }

  function offer(registration) {
    if (!registration.waiting || !navigator.serviceWorker.controller) return;
    if (onMenu() && document.visibilityState === 'visible') {
      apply(registration);
      return;
    }
    updateButton.hidden = false;
    updateButton.onclick = () => {
      const midRun = !onMenu() && arenaElement.dataset.state !== 'finished';
      if (midRun && !confirm('Updating restarts the game and ends this run. Update now?')) return;
      apply(registration);
    };
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload for an update the player accepted, not the first install.
    if (applying) location.reload();
  });

  window.addEventListener('load', async () => {
    let registration;
    try {
      registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    } catch {
      return;
    }
    offer(registration);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') offer(registration);
      });
    });
    const check = () => registration.update().catch(() => {});
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      check();
      offer(registration);
    });
    // Apply a pending update as soon as the player returns to the main menu.
    new MutationObserver(() => offer(registration)).observe(arenaElement, { attributeFilter: ['data-state'] });
  });
})();
