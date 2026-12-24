import { Response } from 'express';
import { ZodSchema } from 'zod';

export function parseBody<T>(schema: ZodSchema<T>, body: unknown, res: Response): T | null {
  const result = schema.safeParse(body);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    res.status(400).json({
      error: firstIssue ? firstIssue.message : 'Invalid request payload.',
      issues: result.error.issues,
    });
    return null;
  }
  return result.data;
}
