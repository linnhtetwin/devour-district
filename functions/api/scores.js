import { getBoard, handle, submitScore } from '../../server/leaderboard.js';

// GET /api/scores?period=week|all: the leaderboard.
export const onRequestGet = (context) => handle(getBoard, context);
// POST /api/scores: post a finished Timed game.
export const onRequestPost = (context) => handle(submitScore, context);
