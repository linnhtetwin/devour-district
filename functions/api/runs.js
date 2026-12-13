import { handle, startRun } from '../../server/leaderboard.js';

// POST /api/runs: a Timed game started. Returns a one-time run ticket.
export const onRequestPost = (context) => handle(startRun, context);
