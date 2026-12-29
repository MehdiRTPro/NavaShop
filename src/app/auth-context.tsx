import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch, ApiClientError, setCsrfToken } from '../lib/api';
import type { CurrencyDisplay } from '../lib/money';

export interface StaffUserSession {
  id: string;
  full_name: string;
  email: string;
  roles: string[];
  permissions: string[];
}

export interface PublicStoreSettings {
  store_name: string;
  currency_display: CurrencyDisplay;
  persian_digits: boolean;
  timezone: string;
  allow_guest_comments: boolean;
  prices_include_tax: boolean;
  seo_title: string;
  seo_description: string;
  store_legal_name?: string;
  store_economic_code?: string;
  store_phone?: string;
  store_address?: string;
  store_stamp_url?: string;
  store_signature_url?: string;
  proforma_signer_name?: string;
}

interface AuthContextValue {
  loading: boolean;
  installed: boolean;
  user: StaffUserSession | null;
  settings: PublicStoreSettings;
  hasPermission: (perm: string) => boolean;
  hasAnyPermission: (perms: string[]) => boolean;
  refreshSession: () => Promise<void>;
  setSessionFromLogin: (user: StaffUserSession, csrfToken: string) => void;
  logout: () => Promise<void>;
}

const DEFAULT_SETTINGS: PublicStoreSettings = {
  store_name: 'فروشگاه نواشاپ',
  currency_display: 'toman',
  persian_digits: true,
  timezone: 'Asia/Tehran',
  allow_guest_comments: true,
  prices_include_tax: true,
  seo_title: 'فروشگاه نواشاپ',
  seo_description: '',
  store_legal_name: '',
  store_economic_code: '',
  store_phone: '',
  store_address: '',
  store_stamp_url: '',
  store_signature_url: '',
  proforma_signer_name: '',
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [installed, setInstalled] = useState(true);
  const [user, setUser] = useState<StaffUserSession | null>(null);
  const [settings, setSettings] = useState<PublicStoreSettings>(DEFAULT_SETTINGS);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const setupRes = await apiFetch<{ data: { installed: boolean } }>('/api/v1/setup/status');
      setInstalled(setupRes.data.installed);
      if (!setupRes.data.installed) {
        setUser(null);
        setLoading(false);
        return;
      }

      const [settingsRes, meRes] = await Promise.allSettled([
        apiFetch<{ data: PublicStoreSettings }>('/api/v1/store/settings'),
        apiFetch<{ data: { user: StaffUserSession; csrf_token: string } }>('/api/v1/admin/auth/me'),
      ]);

      if (settingsRes.status === 'fulfilled') {
        setSettings(settingsRes.value.data);
      }

      if (meRes.status === 'fulfilled') {
        setUser(meRes.value.data.user);
        setCsrfToken(meRes.value.data.csrf_token);
      } else {
        setUser(null);
        setCsrfToken('');
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'NOT_INSTALLED') {
        setInstalled(false);
      }
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const setSessionFromLogin = useCallback((nextUser: StaffUserSession, csrfToken: string) => {
    setInstalled(true);
    setUser(nextUser);
    setCsrfToken(csrfToken);
    apiFetch<{ data: PublicStoreSettings }>('/api/v1/store/settings')
      .then((res) => setSettings(res.data))
      .catch(() => undefined);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/v1/admin/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setCsrfToken('');
    }
  }, []);

  const permSet = useMemo(() => new Set(user?.permissions || []), [user]);

  const hasPermission = useCallback((perm: string) => permSet.has(perm), [permSet]);
  const hasAnyPermission = useCallback((perms: string[]) => perms.some((p) => permSet.has(p)), [permSet]);

  const value = useMemo(
    () => ({
      loading,
      installed,
      user,
      settings,
      hasPermission,
      hasAnyPermission,
      refreshSession,
      setSessionFromLogin,
      logout,
    }),
    [loading, installed, user, settings, hasPermission, hasAnyPermission, refreshSession, setSessionFromLogin, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
