import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { badRequest } from './errors.js';

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw badRequest(
      'Geçersiz istek',
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

export const body = <T extends z.ZodType>(req: FastifyRequest, s: T) => parse(s, req.body);
export const query = <T extends z.ZodType>(req: FastifyRequest, s: T) => parse(s, req.query);
export const params = <T extends z.ZodType>(req: FastifyRequest, s: T) => parse(s, req.params);

export const idParam = z.object({ id: z.string().min(1).max(64) });
