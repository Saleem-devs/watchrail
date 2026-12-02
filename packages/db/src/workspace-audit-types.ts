export const WORKSPACE_AUDIT_RESOURCE_TYPES = [
  'monitor',
  'api_credential',
  'secret',
  'maintenance_window',
  'incident',
  'status_page_incident',
] as const;
export type WorkspaceAuditResourceType = (typeof WORKSPACE_AUDIT_RESOURCE_TYPES)[number];
export type WorkspaceAuditActorType = 'user' | 'api_key' | 'principal' | 'development';
