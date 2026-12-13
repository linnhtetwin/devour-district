// Tests for server/leaderboard.js and server/worker.js on the local D1 stand-in. Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createD1 } from './d1-shim.js';
import { clearBoardCache, cleanName, getBoard, handle, makeTicket, pruneWeeks, RANK_CAP, submitScore, weekPeriod } from '../server/leaderboard.js';

const call = async (handler, env, { method = 'GET', body, url = 'https://game.test/api/scores', player } = {}) => {
  const headers = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' };
  if (player) headers['x-player-id'] = player;
  const request = new Request(url, { method, headers, body: body && JSON.stringify(body) });
  const response = await handle(handler, { request, env });
  return { status: response.status, body: await response.json() };
};

// A run ticket from `seconds` ago, as if a full game had been played.
const playedRun = (env, seconds = 95) => makeTicket(env, Date.now() - seconds * 1000);
const fresh = () => { clearBoardCache(); return { DB: createD1() }; };

const alice = 'player-alice-0000000001';
const bob = 'player-bob-00000000000002';
const score = (runId, playerId, points, name = 'Alice') =>
  ({ runId, playerId, name, score: points, level: 7, eaten: 120, bestCombo: 30 });

test('names allow any script but no links or symbols', () => {
  assert.equal(cleanName('  Hole   Master '), 'Hole Master');
  assert.equal(cleanName('မောင်မောင်'), 'မောင်မောင်');
  assert.equal(cleanName('a'), null);
  assert.equal(cleanName('x'.repeat(17)), null);
  assert.equal(cleanName('<script>'), null);
  assert.equal(cleanName('site.com/win'), null);
});

test('week periods start on Monday, UTC', () => {
  assert.equal(weekPeriod(Date.UTC(2026, 11, 13, 23)), 'week-2026-12-07');
  assert.equal(weekPeriod(Date.UTC(2026, 11, 14, 0)), 'week-2026-12-14');
});

test('posts a score, ranks players and keeps each player\'s best', async () => {
  const env = fresh();
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 900) })).status, 200);
  const bobPost = await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), bob, 1200, 'Bob') });
  assert.equal(bobPost.body.all.rank, 1);
  // A lower score keeps Alice's best but takes her new name.
  const lower = await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 400, 'Ally') });
  assert.equal(lower.body.all.score, 900);
  assert.equal(lower.body.all.rank, 2);

  clearBoardCache();
  const board = await call(getBoard, env, { url: 'https://game.test/api/scores?period=all', player: alice });
  assert.deepEqual(board.body.entries.map(({ name, score: points, mine }) => [name, points, mine]),
    [['Bob', 1200, false], ['Ally', 900, true]]);
  assert.equal((await call(getBoard, env)).body.entries.length, 2);
});

test('rejects forged, too-quick, expired and implausible runs', async () => {
  const env = fresh();
  const runId = await playedRun(env);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(runId, alice, 500) })).status, 200);
  const [, nonce, signature] = runId.split('.');
  const backdated = `${Date.now() - 500_000}.${nonce}.${signature}`;
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(backdated, alice, 500) })).status, 409);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await makeTicket({ IP_SALT: 'other' }, Date.now() - 95_000), alice, 500) })).status, 409);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env, 3 * 60 * 60), alice, 500) })).status, 409);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env, 20), alice, 500) })).status, 400);
  assert.equal((await call(submitScore, env, { method: 'POST', body: { ...score(await playedRun(env), alice, 500), eaten: 0 } })).status, 400);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score('made-up', alice, 500) })).status, 409);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 500, 'http://x') })).status, 400);
});

test('posting the same best again writes nothing; the rate limit applies to posts', async () => {
  let allowed = 2;
  const env = { ...fresh(), POST_LIMIT: { limit: async () => ({ success: allowed-- > 0 }) } };
  const changes = [];
  const batch = env.DB.batch;
  env.DB.batch = async (statements) => { const results = await batch(statements); changes.push(results.map((r) => r.meta.changes)); return results; };
  await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 700) });
  await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 300) });
  assert.deepEqual(changes, [[1, 1], [0, 0]]);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 900) })).status, 429);
});

// Adds `count` players with scores 1000, 999, ... to a board, as fast as possible.
async function crowd(env, count, period = 'all') {
  const insert = env.DB.prepare('INSERT INTO bests VALUES (?, ?, ?, ?, 1, 1, ?)');
  await env.DB.batch(Array.from({ length: count }, (_, index) => insert.bind(period, `k${index}`, `P${index + 1}`, 100_000 - index, index)));
}

test('a big board shows the top 5, your row and the bottom 3', async () => {
  const env = fresh();
  await crowd(env, 50);
  await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 99_980) });
  clearBoardCache();
  const plain = await call(getBoard, env, { url: 'https://game.test/api/scores?period=all', player: alice });
  assert.equal(plain.body.players, 51);
  assert.deepEqual(plain.body.entries.map((entry) => entry.rank), [1, 2, 3, 4, 5, 49, 50, 51]);
  assert.deepEqual(plain.body.entries.slice(-3).map((entry) => entry.name), ['P48', 'P49', 'P50']);
  const asked = await call(getBoard, env, { url: 'https://game.test/api/scores?period=all&me=1', player: alice });
  assert.deepEqual(asked.body.entries.map((entry) => [entry.rank, entry.mine]),
    [[1, false], [2, false], [3, false], [4, false], [5, false], [22, true], [49, false], [50, false], [51, false]]);
});

test('a small board is shown whole', async () => {
  const env = fresh();
  await crowd(env, 9);
  assert.deepEqual((await call(getBoard, env, { url: 'https://game.test/api/scores?period=all' })).body.entries.map((entry) => entry.rank),
    [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('ranks are counted from the closer end, and show as "1,000+" past both caps', async () => {
  const env = fresh();
  await crowd(env, RANK_CAP + 5);
  // Near the bottom: counted from below.
  const low = await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 50) });
  assert.deepEqual([low.body.all.rank, low.body.all.beyond], [RANK_CAP + 6, undefined]);
  // In the middle of a board bigger than both caps.
  const env2 = fresh();
  await crowd(env2, 2 * RANK_CAP + 10);
  const middle = await call(submitScore, env2, { method: 'POST', body: score(await playedRun(env2), bob, 100_000 - RANK_CAP - 4, 'Bob') });
  assert.deepEqual([middle.body.all.rank, middle.body.all.beyond], [RANK_CAP + 1, true]);
});

test('the player count follows joins, improvements and removals', async () => {
  const env = fresh();
  const players = async () => (await env.DB.prepare("SELECT players FROM board_counts WHERE period = 'all'").first()).players;
  await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 100) });
  await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 200) });
  await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), bob, 300, 'Bob') });
  assert.equal(await players(), 2);
  await env.DB.prepare("DELETE FROM bests WHERE name = 'Bob'").run();
  assert.equal(await players(), 1);
});

test('the weekly cleanup deletes finished weeks only', async () => {
  const env = fresh();
  const insert = 'INSERT INTO bests VALUES (?, ?, \'P\', 1, 1, 1, 0)';
  for (const period of ['all', 'week-2026-11-30', 'week-2026-12-07', 'week-2026-12-14']) await env.DB.prepare(insert).bind(period, 'k').run();
  assert.equal(await pruneWeeks(env, Date.UTC(2026, 11, 14, 0, 5)), 2);
  const { results } = await env.DB.prepare('SELECT period FROM bests ORDER BY period').all();
  assert.deepEqual(results.map((row) => row.period), ['all', 'week-2026-12-14']);
  const counts = await env.DB.prepare('SELECT period, players FROM board_counts ORDER BY period').all();
  assert.deepEqual(counts.results.map((row) => [row.period, row.players]), [['all', 1], ['week-2026-12-14', 1]]);
});

test('the migrations keep existing bests', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { readFileSync } = await import('node:fs');
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_leaderboard.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO bests VALUES ('all', 'k', 'Kept', 123, 4, 5, 6); INSERT INTO runs VALUES ('r', 1, 'ip', 0)");
  db.exec(readFileSync(new URL('../migrations/0002_lean_leaderboard.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migrations/0003_board_counts.sql', import.meta.url), 'utf8'));
  assert.equal(db.prepare("SELECT players FROM board_counts WHERE period = 'all'").get().players, 1);
  assert.deepEqual({ ...db.prepare('SELECT name, score FROM bests').get() }, { name: 'Kept', score: 123 });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('runs', 'scores')").get().n, 0);
});

test('says when no database is bound', async () => {
  assert.equal((await call(getBoard, {})).status, 503);
});

test('the Worker routes the API and hands everything else to the game files', async () => {
  const { default: worker } = await import('../server/worker.js');
  const env = { DB: createD1(), ASSETS: { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) } };
  assert.equal((await worker.fetch(new Request('https://game.test/api/scores'), env)).status, 200);
  assert.equal((await worker.fetch(new Request('https://game.test/api/runs', { method: 'POST' }), env)).status, 200);
  assert.equal((await worker.fetch(new Request('https://game.test/api/runs'), env)).status, 405);
  assert.equal(await (await worker.fetch(new Request('https://game.test/missing.png'), env)).text(), 'asset /missing.png');
});
