import type { NextFunction, Request, Response } from 'express';
import type { z, ZodTypeAny } from 'zod';

type Parts = { body?: ZodTypeAny; params?: ZodTypeAny; query?: ZodTypeAny };

export interface Validated<P extends Parts> {
  body: P['body'] extends ZodTypeAny ? z.infer<P['body']> : undefined;
  params: P['params'] extends ZodTypeAny ? z.infer<P['params']> : undefined;
  query: P['query'] extends ZodTypeAny ? z.infer<P['query']> : undefined;
}

/** Parses request parts with Zod; failures reach the central error handler as 400s. */
export function validate<P extends Parts>(parts: P) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      res.locals.valid = {
        body: parts.body ? parts.body.parse(req.body) : undefined,
        params: parts.params ? parts.params.parse(req.params) : undefined,
        query: parts.query ? parts.query.parse(req.query) : undefined,
      } satisfies Validated<P>;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function valid<P extends Parts>(res: Response): Validated<P> {
  return res.locals.valid as Validated<P>;
}
