export interface StaffSessionRow {
  id: string;
  token_hash: string;
  user_id: string;
  csrf_token: string;
  ip: string;
  user_agent: string;
  last_seen_at: string;
  expires_at: string;
  created_at: string;
}

export interface CustomerRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  password_hash: string;
  is_active: number;
  notes: string;
  failed_login_attempts: number;
  locked_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerRefreshTokenRow {
  id: string;
  customer_id: string;
  token_hash: string;
  family_id: string;
  revoked_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface EmailSender {
  isConfigured(): boolean;
  sendPasswordReset(toEmail: string, resetToken: string): Promise<void>;
}

export class NoopEmailSender implements EmailSender {
  isConfigured(): boolean {
    return false;
  }
  async sendPasswordReset(): Promise<void> {
    throw new Error('SMTP is not configured; use CLI: npm run cli user:reset-password <email>');
  }
}
