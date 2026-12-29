export type AuditActorType = 'staff' | 'customer' | 'system' | 'cli';

export interface AuditLogRow {
  id: string;
  actor_type: AuditActorType;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip: string;
  request_id: string;
  diff_json: string;
  created_at: string;
}

export interface CreateAuditInput {
  actorType: AuditActorType;
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ip?: string;
  requestId?: string;
  diff?: Record<string, unknown>;
}
