import type { RequestHandler } from 'express';
import { logger } from '../utils/logger.js';

/** Logs method, path (without query string), status and duration. Bodies and headers are never logged. */
export const requestLogger: RequestHandler = (req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    logger.info('request', { method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms) });
  });
  next();
};
