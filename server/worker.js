// Cloudflare Worker entry point: the leaderboard API under /api, and the game files from dist/
// (the ASSETS binding in wrangler.toml) for everything else.
import { getBoard, handle, pruneWeeks, startRun, submitScore } from './leaderboard.js';

const routes = {
  '/api/runs': { POST: startRun },
  '/api/scores': { GET: getBoard, POST: submitScore },
};

export default {
  async fetch(request, env) {
    const route = routes[new URL(request.url).pathname];
    if (!route) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    const handler = route[request.method];
    if (!handler) return new Response('Method not allowed', { status: 405, headers: { allow: Object.keys(route).join(', ') } });
    return handle(handler, { request, env });
  },

  // The weekly cron in wrangler.toml clears out weeks that have finished, to save storage.
  async scheduled(controller, env, context) {
    if (env.DB) context.waitUntil(pruneWeeks(env, controller.scheduledTime));
  },
};
