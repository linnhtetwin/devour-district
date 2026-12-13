// Timed-mode leaderboard API, for Cloudflare Pages Functions with a D1 database bound as DB.
// The routes in functions/api call these handlers. tools/dev-server.js runs them locally.
//
// Anti-cheat is basic: a score needs a one-time run ticket that is at least as old as a real
// game, and must pass sanity limits. A determined cheater can still post a fake score, so
// use the moderation queries in README.md when needed.

const BOARD_SIZE = 20;
const NAME_MIN = 2;
const NAME_MAX = 16;
const MAX_SCORE = 250_000;
const MAX_POINTS_PER_BITE = 4_000;
const MAX_RUN_SECONDS = 2 * 60 * 60;
const RUN_LIMIT = 40;
const RUN_LIMIT_WINDOW = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

const fail = (status, error) => json({ error }, status);

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// Only a salted hash of the IP address is stored, for rate limiting.
function ipHash(request, env) {
  return sha256(`${env.IP_SALT ?? 'devour-district'}:${request.headers.get('cf-connecting-ip') ?? 'local'}`);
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

export async function startRun(request, env) {
  const now = Date.now();
  const ip = await ipHash(request, env);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS count FROM runs WHERE ip_hash = ? AND started_at > ?')
    .bind(ip, now - RUN_LIMIT_WINDOW).first();
  if (recent.count >= RUN_LIMIT) return fail(429, 'Too many games started. Try again in a few minutes.');
  const runId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM runs WHERE started_at < ?').bind(now - DAY),
    env.DB.prepare('INSERT INTO runs (id, started_at, ip_hash) VALUES (?, ?, ?)').bind(runId, now, ip),
  ]);
  return json({ runId });
}

async function standing(env, period, key) {
  const mine = await env.DB.prepare('SELECT name, score, level, best_combo AS bestCombo FROM bests WHERE period = ? AND player_key = ?')
    .bind(period, key).first();
  if (!mine) return null;
  const above = await env.DB.prepare('SELECT COUNT(*) AS count FROM bests WHERE period = ? AND score > ?')
    .bind(period, mine.score).first();
  return { ...mine, rank: above.count + 1 };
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
  if (typeof runId !== 'string' || !validPlayerId(playerId)) return fail(400, 'Invalid request.');
  if (!count(score, MAX_SCORE) || !count(level, 99) || !count(eaten, 100_000) || !count(bestCombo, eaten)
    || score > eaten * MAX_POINTS_PER_BITE) {
    return fail(400, 'This score could not be verified.');
  }

  const now = Date.now();
  const run = await env.DB.prepare('SELECT started_at, used FROM runs WHERE id = ?').bind(runId).first();
  if (!run || run.used) return fail(409, 'This game was already posted or has expired.');
  const seconds = (now - run.started_at) / 1000;
  if (seconds < Number(env.MIN_RUN_SECONDS ?? 85) || seconds > MAX_RUN_SECONDS) {
    return fail(400, 'This score could not be verified.');
  }
  // Claiming the run first means two posts of the same game can't both succeed.
  const claim = await env.DB.prepare('UPDATE runs SET used = 1 WHERE id = ? AND used = 0').bind(runId).run();
  if (!claim.meta.changes) return fail(409, 'This game was already posted.');

  const key = await playerKey(playerId);
  const ip = await ipHash(request, env);
  const week = weekPeriod(now);
  // The name always follows the player's latest choice; the score only ever goes up.
  const upsert = `INSERT INTO bests (period, player_key, name, score, level, best_combo, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (period, player_key) DO UPDATE SET
      name = excluded.name,
      level = CASE WHEN excluded.score > bests.score THEN excluded.level ELSE bests.level END,
      best_combo = CASE WHEN excluded.score > bests.score THEN excluded.best_combo ELSE bests.best_combo END,
      updated_at = CASE WHEN excluded.score > bests.score THEN excluded.updated_at ELSE bests.updated_at END,
      score = MAX(bests.score, excluded.score)`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO scores (run_id, player_key, name, score, level, eaten, best_combo, created_at, ip_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(runId, key, name, score, level, eaten, bestCombo, now, ip),
    env.DB.prepare(upsert).bind('all', key, name, score, level, bestCombo, now),
    env.DB.prepare(upsert).bind(week, key, name, score, level, bestCombo, now),
  ]);
  return json({ name, score, week: await standing(env, week, key), all: await standing(env, 'all', key) });
}

export async function getBoard(request, env) {
  const all = new URL(request.url).searchParams.get('period') === 'all';
  const period = all ? 'all' : weekPeriod(Date.now());
  const { results } = await env.DB.prepare(
    `SELECT name, score, level, best_combo AS bestCombo, player_key FROM bests
     WHERE period = ? ORDER BY score DESC, updated_at ASC LIMIT ?`).bind(period, BOARD_SIZE).all();
  const playerId = request.headers.get('x-player-id');
  const key = validPlayerId(playerId) ? await playerKey(playerId) : null;
  const entries = results.map(({ player_key: owner, ...entry }, index) => ({ ...entry, rank: index + 1, mine: owner === key }));
  const you = key && !entries.some((entry) => entry.mine) ? await standing(env, period, key) : null;
  return json({ period: all ? 'all' : 'week', entries, you });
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
