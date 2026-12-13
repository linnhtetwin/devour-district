// Tests for server/leaderboard.js and server/worker.js on the local D1 stand-in. Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createD1 } from './d1-shim.js';
import { cleanName, getBoard, handle, startRun, submitScore, weekPeriod } from '../server/leaderboard.js';

const call = async (handler, env, { method = 'GET', body, url = 'https://game.test/api/scores', player } = {}) => {
  const headers = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' };
  if (player) headers['x-player-id'] = player;
  const request = new Request(url, { method, headers, body: body && JSON.stringify(body) });
  const response = await handle(handler, { request, env });
  return { status: response.status, body: await response.json() };
};

// Starts a run and backdates it, as if a full game had been played.
async function playedRun(env, seconds = 95) {
  const { body } = await call(startRun, env, { method: 'POST' });
  await env.DB.prepare('UPDATE runs SET started_at = ? WHERE id = ?').bind(Date.now() - seconds * 1000, body.runId).run();
  return body.runId;
}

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
  const env = { DB: createD1() };
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 900) })).status, 200);
  const bobPost = await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), bob, 1200, 'Bob') });
  assert.equal(bobPost.body.all.rank, 1);
  // A lower score keeps Alice's best but takes her new name.
  const lower = await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 400, 'Ally') });
  assert.equal(lower.body.all.score, 900);
  assert.equal(lower.body.all.rank, 2);

  const board = await call(getBoard, env, { url: 'https://game.test/api/scores?period=all', player: alice });
  assert.deepEqual(board.body.entries.map(({ name, score: points, mine }) => [name, points, mine]),
    [['Bob', 1200, false], ['Ally', 900, true]]);
  assert.equal((await call(getBoard, env)).body.entries.length, 2);
});

test('rejects reused, too-quick and implausible runs', async () => {
  const env = { DB: createD1() };
  const runId = await playedRun(env);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(runId, alice, 500) })).status, 200);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(runId, alice, 500) })).status, 409);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env, 20), alice, 500) })).status, 400);
  assert.equal((await call(submitScore, env, { method: 'POST', body: { ...score(await playedRun(env), alice, 500), eaten: 0 } })).status, 400);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score('made-up', alice, 500) })).status, 409);
  assert.equal((await call(submitScore, env, { method: 'POST', body: score(await playedRun(env), alice, 500, 'http://x') })).status, 400);
});

test('limits how many games one address can start', async () => {
  const env = { DB: createD1() };
  for (let index = 0; index < 40; index++) assert.equal((await call(startRun, env, { method: 'POST' })).status, 200);
  assert.equal((await call(startRun, env, { method: 'POST' })).status, 429);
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
