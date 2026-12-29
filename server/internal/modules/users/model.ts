export interface StaffUserRow {
  id: string;
  full_name: string;
  email: string;
  password_hash: string;
  is_active: number;
  failed_login_attempts: number;
  locked_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffUserPublic {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  roles: { id: string; slug: string; name: string }[];
  created_at: string;
  updated_at: string;
}
