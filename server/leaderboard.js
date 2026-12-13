// Timed-mode leaderboard API, for a Cloudflare Worker with a D1 database bound as DB.
// server/worker.js routes requests here; tools/dev-server.js runs them locally.
//
// Built to stay inside the D1 free plan (5M rows read and 100k rows written a day):
// - Starting a game writes nothing: the run ticket is signed by the Worker, not stored.
// - Posting writes only when it changes something: a new best, or a new name.
// - The board shows the top 5, your own row and the bottom 3, read straight from an index
//   (about 9 rows). The shared part is kept in memory for a short while, so many players
//   opening the board at once cost one query.
// - board_counts keeps each board's player count, so the bottom rows can be numbered.
// - Your rank is counted from whichever end of the board is closer, up to a cap each way;
//   only a player in the middle of a very large board sees "1,000+".
// - A weekly cron deletes finished weeks (see worker.js).
//
// Anti-cheat is basic: a score needs a ticket at least as old as a real game, and must pass
// sanity limits. A determined cheater can still post a fake score, so use the moderation
// queries in README.md when needed.

const TOP_SIZE = 5;
const BOTTOM_SIZE = 3;
const NAME_MIN = 2;
const NAME_MAX = 16;
const MAX_SCORE = 250_000;
const MAX_POINTS_PER_BITE = 4_000;
const MAX_RUN_SECONDS = 2 * 60 * 60;
const BOARD_CACHE_MS = 30_000;
// Counting a rank reads one row per player counted, so each count stops here.
export const RANK_CAP = 1000;
const VIEW_RANK_CAP = 200;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

const fail = (status, error) => json({ error }, status);
const encoder = new TextEncoder();
const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(text))).slice(0, 32);
}

const secret = (env) => env.IP_SALT ?? 'devour-district';

async function sign(env, text) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(`run:${secret(env)}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(text))).slice(0, 32);
}

// A run ticket is "<start time>.<random>.<signature>". Only this Worker can make one, and the
// start time inside it can't be changed, so no database row is needed to check it.
export async function makeTicket(env, startedAt = Date.now()) {
  const body = `${startedAt}.${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
  return `${body}.${await sign(env, body)}`;
}

async function ticketStart(env, ticket) {
  if (typeof ticket !== 'string' || ticket.length > 80) return null;
  const parts = ticket.split('.');
  if (parts.length !== 3) return null;
  const body = `${parts[0]}.${parts[1]}`;
  if (parts[2] !== await sign(env, body)) return null;
  const startedAt = Number(parts[0]);
  return Number.isSafeInteger(startedAt) ? startedAt : null;
}

// Each device keeps a random player ID. The database stores only its hash.
function validPlayerId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(id);
}

const playerKey = (id) => sha256(`player:${id}`);

export function weekPeriod(time) {
  const date = new Date(time);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - sinceMonday));
  return `week-${monday.toISOString().slice(0, 10)}`;
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

// Letters and numbers from any script (Myanmar included), spaces and . _ ' -
export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').replace(/\s+/gu, ' ').trim();
  const length = segmenter ? [...segmenter.segment(name)].length : [...name].length;
  if (length < NAME_MIN || length > NAME_MAX) return null;
  return /^[\p{L}\p{M}\p{N} ._'-]+$/u.test(name) ? name : null;
}

const count = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;

// The shared part of each board (top, bottom and player count), kept in this Worker's memory
// for a short while.
const boardCache = new Map();

export function clearBoardCache() {
  boardCache.clear();
}

const playersOn = async (env, period) =>
  (await env.DB.prepare('SELECT players FROM board_counts WHERE period = ?').bind(period).first())?.players ?? 0;

async function boardOf(env, period) {
  const cached = boardCache.get(period);
  if (cached && Date.now() - cached.at < BOARD_CACHE_MS) return cached;
  const players = await playersOn(env, period);
  const columns = 'SELECT name, score, level, best_combo AS bestCombo, player_key FROM bests WHERE period = ?';
  // A small board is shown whole.
  const whole = players <= TOP_SIZE + BOTTOM_SIZE + 1;
  const { results: top } = await env.DB.prepare(`${columns} ORDER BY score DESC, updated_at ASC LIMIT ?`)
    .bind(period, whole ? players : TOP_SIZE).all();
  const rows = top.map((row, index) => ({ ...row, rank: index + 1 }));
  if (!whole) {
    // The same order read backwards from the end of the index.
    const { results: bottom } = await env.DB.prepare(`${columns} ORDER BY score ASC, updated_at DESC LIMIT ?`)
      .bind(period, BOTTOM_SIZE).all();
    rows.push(...bottom.reverse().map((row, index) => ({ ...row, rank: players - BOTTOM_SIZE + 1 + index })));
  }
  const board = { at: Date.now(), players, rows };
  boardCache.set(period, board);
  return board;
}

// A player's best and rank. The rank is counted from the top, or failing that from the
// bottom, at most `cap` rows each way; past both it is reported as "cap+".
async function standing(env, period, key, cap, players) {
  const mine = await env.DB.prepare('SELECT name, score, level, best_combo AS bestCombo, updated_at FROM bests WHERE period = ? AND player_key = ?')
    .bind(period, key).first();
  if (!mine) return null;
  const { updated_at: updatedAt, ...entry } = mine;
  // Each count is two index ranges (higher scores, then equal scores posted earlier or later),
  // stopped after `cap` rows.
  const count = (direction, before) => env.DB.prepare(`SELECT COUNT(*) AS count FROM (
      SELECT 1 FROM bests WHERE period = ?1 AND score ${direction} ?2
      UNION ALL SELECT 1 FROM bests WHERE period = ?1 AND score = ?2 AND updated_at ${before} ?3
      LIMIT ?4)`).bind(period, entry.score, updatedAt, cap).first();
  const above = await count('>', '<');
  if (above.count < cap) return { ...entry, rank: above.count + 1 };
  const total = players ?? await playersOn(env, period);
  const below = await count('<', '>');
  if (below.count < cap) return { ...entry, rank: total - below.count };
  return { ...entry, rank: cap + 1, beyond: true };
}

export async function startRun(request, env) {
  return json({ runId: await makeTicket(env) });
}

export async function submitScore(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Invalid request.');
  }
  const { runId, playerId, score, level, eaten, bestCombo } = body ?? {};
  const name = cleanName(body?.name);
  if (!name) return fail(400, `Use ${NAME_MIN}–${NAME_MAX} letters or numbers. Spaces and . _ ' - are allowed.`);
  if (!validPlayerId(playerId)) return fail(400, 'Invalid request.');
  if (!count(score, MAX_SCORE) || !count(level, 99) || !count(eaten, 100_000) || !count(bestCombo, eaten)
    || score > eaten * MAX_POINTS_PER_BITE) {
    return fail(400, 'This score could not be verified.');
  }
  const now = Date.now();
  const startedAt = await ticketStart(env, runId);
  if (startedAt === null) return fail(409, 'This game has expired. Play another one to post a score.');
  const seconds = (now - startedAt) / 1000;
  if (seconds > MAX_RUN_SECONDS) return fail(409, 'This game has expired. Play another one to post a score.');
  if (seconds < Number(env.MIN_RUN_SECONDS ?? 85)) return fail(400, 'This score could not be verified.');
  // Optional Cloudflare rate limit (wrangler.toml [[ratelimits]]): a few posts a minute per address.
  if (env.POST_LIMIT) {
    const { success } = await env.POST_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' });
    if (!success) return fail(429, 'Too many scores posted. Try again in a minute.');
  }

  const key = await playerKey(playerId);
  const week = weekPeriod(now);
  // The name always follows the player's latest choice and the score only ever goes up. The
  // WHERE clause skips the write entirely when neither changes.
  const upsert = `INSERT INTO bests (period, player_key, name, score, level, best_combo, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (period, player_key) DO UPDATE SET
      name = excluded.name,
      level = CASE WHEN excluded.score > bests.score THEN excluded.level ELSE bests.level END,
      best_combo = CASE WHEN excluded.score > bests.score THEN excluded.best_combo ELSE bests.best_combo END,
      updated_at = CASE WHEN excluded.score > bests.score THEN excluded.updated_at ELSE bests.updated_at END,
      score = MAX(bests.score, excluded.score)
    WHERE excluded.score > bests.score OR excluded.name IS NOT bests.name`;
  const results = await env.DB.batch([
    env.DB.prepare(upsert).bind('all', key, name, score, level, bestCombo, now),
    env.DB.prepare(upsert).bind(week, key, name, score, level, bestCombo, now),
  ]);
  if (results.some((result) => result.meta?.changes)) clearBoardCache();
  return json({ name, score, week: await standing(env, week, key, RANK_CAP), all: await standing(env, 'all', key, RANK_CAP) });
}

export async function getBoard(request, env) {
  const url = new URL(request.url);
  const all = url.searchParams.get('period') === 'all';
  const period = all ? 'all' : weekPeriod(Date.now());
  const { players, rows } = await boardOf(env, period);
  const playerId = request.headers.get('x-player-id');
  const key = validPlayerId(playerId) ? await playerKey(playerId) : null;
  const entries = rows.map(({ player_key: owner, ...entry }) => ({ ...entry, mine: owner === key }));
  // Your own row, when it isn't already shown, costs a lookup and a short count, so it is
  // only fetched for players who asked for it (the game does once it has posted a score).
  if (key && url.searchParams.get('me') === '1' && !entries.some((entry) => entry.mine)) {
    const you = await standing(env, period, key, VIEW_RANK_CAP, players);
    if (you) {
      const at = entries.findIndex((entry) => entry.rank > you.rank);
      entries.splice(at === -1 ? entries.length : at, 0, { ...you, mine: true });
    }
  }
  // Entries are in rank order; the game shows "⋯" wherever the ranks skip.
  return json({ period: all ? 'all' : 'week', players, entries });
}

// Deletes the rows of weeks that have finished. Run weekly by the cron in worker.js.
export async function pruneWeeks(env, now = Date.now()) {
  // The count rows go first, so the delete trigger finds nothing to update for each row.
  const [, result] = await env.DB.batch([
    env.DB.prepare("DELETE FROM board_counts WHERE period LIKE 'week-%' AND period < ?").bind(weekPeriod(now)),
    env.DB.prepare("DELETE FROM bests WHERE period LIKE 'week-%' AND period < ?").bind(weekPeriod(now)),
  ]);
  clearBoardCache();
  return result.meta?.changes ?? 0;
}

// Wraps a handler with the checks every route needs.
export async function handle(handler, { request, env }) {
  if (!env.DB) return fail(503, 'The leaderboard is not set up yet.');
  try {
    return await handler(request, env);
  } catch (error) {
    console.error(error);
    return fail(500, 'The leaderboard is unavailable right now.');
  }
}
