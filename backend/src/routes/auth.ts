import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { query } from '../config/db';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { AuthedRequest, UserRole } from '../types';
import { parseBody } from '../utils/validate';

const router = Router();

const loginSchema = z.object({
  email: z.string().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

interface DbUserRow {
  id: string;
  full_name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  department_id: string | null;
  line_name: string | null;
  shift: string;
  is_active: boolean;
}

router.post('/login', async (req, res) => {
  const body = parseBody(loginSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query<DbUserRow>(
      `SELECT id, full_name, email, password_hash, role, department_id, line_name, shift, is_active
       FROM users
       WHERE LOWER(email) = LOWER($1)`,
      [body.email.trim()]
    );

    const user = rows[0];
    if (!user) {
      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }

    const valid = await bcrypt.compare(body.password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }

    if (!user.is_active) {
      res.status(403).json({ error: 'This account is deactivated. Contact CEO/Admin.' });
      return;
    }

    const token = jwt.sign(
      { sub: user.id, role: user.role },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
    );

    const { password_hash: _ignored, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

router.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

export default router;
