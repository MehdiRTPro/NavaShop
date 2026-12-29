export interface RoleRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  is_system: number;
  created_at: string;
}

export interface PermissionRow {
  code: string;
  module: string;
  description: string;
}

export interface RoleWithPermissions extends RoleRow {
  permissions: string[];
}
