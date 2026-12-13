'use strict';

// Timed-mode leaderboard client. game.js calls leaderboard.startRun() when a game starts and
// leaderboard.offer() when it ends. Without a connection or an API (offline, or a plain file
// server), the leaderboard just stays out of the way.
window.leaderboard = (() => {
  const $ = (id) => document.getElementById(id);
  const form = $('post-score');
  const nameInput = $('player-name');
  const postButton = $('post-button');
  const postStatus = $('post-status');
  const dialogBoard = $('dialog-board');
  const board = $('board');
  const list = $('board-list');
  const boardStatus = $('board-status');
  const tabs = { week: $('tab-week'), all: $('tab-all') };
  const format = new Intl.NumberFormat('en-US').format;
  const store = {
    get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* Kept for this visit only. */ } },
  };

  let playerId = store.get('devour-district-player');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(playerId ?? '')) {
    playerId = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    store.set('devour-district-player', playerId);
  }
  nameInput.value = store.get('devour-district-name') ?? '';

  // Boards already loaded, so switching tabs or reopening doesn't ask the server again.
  const boards = new Map();
  const BOARD_FRESH_MS = 30_000;
  let runId = null;
  let result = null;
  let period = 'week';
  let returnFocus = null;

  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { 'content-type': 'application/json', 'x-player-id': playerId, ...options.headers } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error ?? 'The leaderboard is unavailable right now.');
    return body;
  }

  function setStatus(element, text, error = false) {
    element.textContent = text;
    element.hidden = !text;
    element.toggleAttribute('data-error', error);
  }

  function startRun(mode) {
    runId = null;
    offer(null);
    if (mode !== 'timed' || !location.protocol.startsWith('http')) return;
    api('api/runs', { method: 'POST' }).then((body) => { runId = body.runId; }, () => {});
  }

  // Shows the name form on the end screen, or hides it when given nothing.
  function offer(finished) {
    result = finished;
    const canPost = Boolean(finished && runId && finished.score > 0);
    form.hidden = !canPost;
    postButton.disabled = false;
    nameInput.disabled = false;
    setStatus(postStatus, '');
    dialogBoard.hidden = !finished || !location.protocol.startsWith('http');
    if (finished && !canPost && finished.score > 0 && location.protocol.startsWith('http')) {
      setStatus(postStatus, 'This game can’t be posted: the leaderboard was offline when it started.', true);
    }
  }

  const rankText = (standing) => standing.beyond ? `${format(standing.rank - 1)}+` : format(standing.rank);
  const ordinal = (standing) => standing ? `#${rankText(standing)}` : '–';

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!result || !runId) return;
    const name = nameInput.value.normalize('NFC').replace(/\s+/g, ' ').trim();
    nameInput.value = name;
    postButton.disabled = true;
    nameInput.disabled = true;
    setStatus(postStatus, 'Posting…');
    try {
      const body = await api('api/scores', { method: 'POST', body: JSON.stringify({ ...result, runId, playerId, name }) });
      store.set('devour-district-name', body.name);
      store.set('devour-district-posted', '1');
      boards.clear();
      runId = null;
      form.hidden = true;
      const kept = body.all && body.all.score > body.score ? ` Your best stays ${format(body.all.score)}.` : '';
      setStatus(postStatus, `Posted! ${ordinal(body.week)} this week · ${ordinal(body.all)} all time.${kept}`);
      dialogBoard.focus();
    } catch (error) {
      postButton.disabled = false;
      nameInput.disabled = false;
      setStatus(postStatus, error.message, true);
      nameInput.focus();
    }
  });

  const places = ['1st', '2nd', '3rd'];

  function row(entry) {
    const item = document.createElement('li');
    item.classList.toggle('mine', Boolean(entry.mine));
    // The top three get gold, silver and bronze medals.
    if (entry.rank <= 3) item.classList.add(`place-${entry.rank}`);
    const rank = document.createElement('span');
    rank.className = 'medal';
    rank.textContent = rankText(entry);
    if (entry.beyond) rank.classList.add('wide');
    rank.setAttribute('aria-label', entry.rank <= 3 ? `${places[entry.rank - 1]} place` : `Rank ${rankText(entry)}`);
    const name = document.createElement('span');
    name.className = 'name';
    const player = document.createElement('b');
    player.textContent = entry.name;
    const detail = document.createElement('small');
    detail.textContent = entry.mine ? `You · Level ${entry.level}` : `Level ${entry.level}`;
    name.append(player, detail);
    const points = document.createElement('span');
    points.className = 'points';
    points.textContent = format(entry.score);
    item.append(rank, name, points);
    return item;
  }

  async function load(next) {
    period = next;
    for (const [key, tab] of Object.entries(tabs)) tab.setAttribute('aria-selected', String(key === period));
    list.replaceChildren();
    setStatus(boardStatus, 'Loading…');
    try {
      const shown = period;
      let saved = boards.get(shown);
      if (!saved || Date.now() - saved.at > BOARD_FRESH_MS) {
        // Your own row is only asked for once you have posted a score.
        const me = store.get('devour-district-posted') ? '&me=1' : '';
        saved = { at: Date.now(), body: await api(`api/scores?period=${shown}${me}`) };
        boards.set(shown, saved);
      }
      const { body } = saved;
      if (shown !== period) return;
      // The server sends the top 5, your row and the bottom 3; "⋯" marks the ranks in between.
      const items = [];
      let previous = 0;
      for (const entry of body.entries) {
        if (entry.beyond || entry.rank > previous + 1) {
          const gap = document.createElement('li');
          gap.className = 'gap';
          gap.textContent = '⋯';
          gap.setAttribute('aria-label', 'Other players');
          items.push(gap);
        }
        items.push(row(entry));
        previous = entry.beyond ? -Infinity : entry.rank;
      }
      list.replaceChildren(...items);
      setStatus(boardStatus, items.length ? `${format(body.players)} ${body.players === 1 ? 'player' : 'players'}` : period === 'week' ? 'No scores yet this week. Be the first!' : 'No scores yet. Be the first!');
    } catch (error) {
      setStatus(boardStatus, navigator.onLine === false ? 'You’re offline. Connect to see the leaderboard.' : error.message, true);
    }
  }

  function open() {
    returnFocus = document.activeElement;
    board.hidden = false;
    tabs[period].focus();
    load(period);
  }

  function close() {
    board.hidden = true;
    returnFocus?.focus?.({ preventScroll: true });
  }

  $('open-board').addEventListener('click', open);
  dialogBoard.addEventListener('click', open);
  $('board-close').addEventListener('click', close);
  tabs.week.addEventListener('click', () => load('week'));
  tabs.all.addEventListener('click', () => load('all'));
  // While the leaderboard is open, keys go to it and not to the game behind it.
  window.addEventListener('keydown', (event) => {
    if (board.hidden) return;
    event.stopImmediatePropagation();
    if (event.key === 'Escape') close();
  }, true);

  return { startRun, offer };
})();
