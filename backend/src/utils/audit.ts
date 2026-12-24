import { PoolClient } from 'pg';
import { query } from '../config/db';
import { AuthenticatedUser } from '../types';

export async function writeAuditLog(
  actor: AuthenticatedUser,
  action: string,
  targetTable: string,
  targetId: string,
  details: Record<string, unknown> | string,
  client?: PoolClient
): Promise<void> {
  const payload = typeof details === 'string' ? { message: details } : details;
  const sql = `
    INSERT INTO audit_logs (actor_user_id, actor_name, actor_role, action, target_table, target_id, details)
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
  `;
  const params = [
    actor.id,
    actor.full_name,
    actor.role,
    action,
    targetTable,
    targetId,
    JSON.stringify(payload),
  ];

  if (client) {
    await client.query(sql, params);
  } else {
    await query(sql, params);
  }
}
