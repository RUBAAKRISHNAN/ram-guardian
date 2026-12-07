import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/httpError.js';
import { logger } from '../utils/logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'Route not found' } });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'validation_error',
        message: 'Request validation failed',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } });
    return;
  }
  // body-parser errors (malformed JSON, too large)
  if (typeof err === 'object' && err && 'type' in err && 'status' in err) {
    const status = Number((err as { status: number }).status) || 400;
    res.status(status).json({ error: { code: 'bad_request', message: status === 413 ? 'Request body too large' : 'Malformed request body' } });
    return;
  }
  logger.error('Unhandled error', { path: req.path, method: req.method, error: err instanceof Error ? err.message : String(err) });
  res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong' } });
};
