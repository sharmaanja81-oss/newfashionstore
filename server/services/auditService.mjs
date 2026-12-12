import crypto from 'node:crypto';
import { execute } from '../db.mjs';

/**
 * Log an administrative event to the audit_log table
 */
export async function logAudit({ userId = null, action, entityType = null, entityId = null, details = {}, ip = null }) {
  try {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    await execute(
      `INSERT INTO audit_log (id, user_id, action, entity_type, entity_id, details, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        action,
        entityType,
        entityId ? String(entityId) : null,
        JSON.stringify(details),
        ip,
        createdAt
      ]
    );
  } catch (err) {
    console.error('[AuditLog] Failed to write audit record:', err.message);
  }
}
