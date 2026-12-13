// Cloudflare Worker entry point. Game files in dist are served straight from static assets
// (configured in wrangler.toml). Requests that match no file, such as /api/*, reach this Worker.
import { getBoard, handle, startRun, submitScore } from './leaderboard.js';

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
};
