import type { RequestHandler } from 'express';

/** Deny private source paths before Vite or the production SPA fallback. */
export const blockPrivateSources: RequestHandler = (req, res, next) => {
  if (/^\/(?:server(?:\/|$)|supabase(?:\/|$)|src\/data\/pastPaperAnswerKeys\.json(?:\/|$)|\.env(?:[./]|$)|\.git(?:\/|$))/.test(req.path)) {
    res.status(404).end();
    return;
  }
  next();
};
