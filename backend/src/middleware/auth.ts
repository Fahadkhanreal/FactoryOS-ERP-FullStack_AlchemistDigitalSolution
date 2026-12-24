import { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../config/db';
import { env } from '../config/env';
import { AuthenticatedUser, AuthedRequest, UserRole } from '../types';

interface JwtPayload {
  sub: string;
  role: UserRole;
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;

    const { rows } = await query<AuthenticatedUser>(
      `SELECT id, full_name, email, role, department_id, line_name, shift, is_active
       FROM users
       WHERE id = $1`,
      [decoded.sub]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      res.status(401).json({ error: 'Active user account not found.' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `403 Forbidden: Role "${req.user.role}" is not permitted to perform this action.`,
      });
      return;
    }
    next();
  };
}
