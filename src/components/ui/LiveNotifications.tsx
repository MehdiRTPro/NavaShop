import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  MessageSquareText,
  ShoppingBag,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatMoneyRial, toPersianDigits } from '../../lib/money';
import {
  isSoundAlertsEnabled,
  playNotificationChime,
  setSoundAlertsEnabled,
  unlockNotificationAudio,
} from '../../lib/notification-sound';

export type AdminNotificationType = 'order_created' | 'comment_created';

export interface OrderCreatedNotification {
  id: string;
  type: 'order_created';
  title: string;
  message: string;
  href: string;
  created_at: string;
  order_id: string;
  order_number: string;
  customer_name: string;
  total_rial: number;
  item_count: number;
}

export interface CommentCreatedNotification {
  id: string;
  type: 'comment_created';
  title: string;
  message: string;
  href: string;
  created_at: string;
  comment_id: string;
  post_id: string;
  post_title: string;
  author_name: string;
  body_preview: string;
}

export type AdminNotification = OrderCreatedNotification | CommentCreatedNotification;

interface LiveNotificationsContextValue {
  notifications: AdminNotification[];
  unreadCount: number;
  soundEnabled: boolean;
  connected: boolean;
  toggleSound: () => void;
  testSound: () => void;
  markAllRead: () => void;
  dismissAlert: (id: string) => void;
}

const LiveNotificationsContext = createContext<LiveNotificationsContextValue | null>(null);

const AUTO_DISMISS_MS = 9000;
const MAX_HISTORY = 40;
const MAX_VISIBLE_ALERTS = 4;

function CornerAlertCard({
  item,
  onDismiss,
}: {
  item: AdminNotification;
  onDismiss: (id: string) => void;
}) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      onDismiss(item.id);
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [item.id, onDismiss, paused]);

  const isOrder = item.type === 'order_created';

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg shadow-slate-900/10 dark:shadow-black/40 p-3.5 text-right transition-all"
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 right-0 w-1 ${
          isOrder ? 'bg-teal-600 dark:bg-teal-400' : 'bg-amber-500 dark:bg-amber-400'
        }`}
      />
      <div className="flex items-start gap-3 pr-2">
        <div
          className={`shrink-0 mt-0.5 w-9 h-9 rounded-lg flex items-center justify-center ${
            isOrder
              ? 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
          }`}
        >
          {isOrder ? <ShoppingBag className="w-4 h-4" /> : <MessageSquareText className="w-4 h-4" />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">{item.title}</p>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              aria-label="بستن اعلان"
              className="shrink-0 p-1 -m-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.message}</p>

          {isOrder ? (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-teal-700 dark:text-teal-300">
                {formatMoneyRial(item.total_rial, 'toman')}
              </span>
              {item.item_count > 0 && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>{toPersianDigits(item.item_count)} کالا</span>
                </>
              )}
            </div>
          ) : (
            item.body_preview && (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 border-r-2 border-slate-200 dark:border-slate-700 pr-2">
                {item.body_preview}
              </p>
            )
          )}

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
              {formatJalaliDateTime(item.created_at)}
            </span>
            <Link
              to={item.href}
              onClick={() => onDismiss(item.id)}
              className={`inline-flex items-center gap-1 text-xs font-medium hover:underline ${
                isOrder ? 'text-teal-700 dark:text-teal-300' : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              <span>{isOrder ? 'مشاهده سفارش' : 'مدیریت دیدگاه‌ها'}</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LiveNotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<AdminNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isSoundAlertsEnabled());
  const [connected, setConnected] = useState(false);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Unlock Web Audio after the first user interaction
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleUnlock = () => {
      unlockNotificationAudio();
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setActiveAlerts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const markAllRead = useCallback(() => {
    setUnreadCount(0);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      setSoundAlertsEnabled(next);
      if (next) {
        unlockNotificationAudio();
        playNotificationChime('comment_created', { force: true });
      }
      return next;
    });
  }, []);

  const testSound = useCallback(() => {
    unlockNotificationAudio();
    playNotificationChime('order_created', { force: true });
  }, []);

  useEffect(() => {
    if (!user || typeof EventSource === 'undefined') {
      setConnected(false);
      return;
    }

    const source = new EventSource('/api/v1/admin/notifications/stream', { withCredentials: true });

    const handleInit = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data) as { notifications?: AdminNotification[] };
        const items = Array.isArray(payload.notifications) ? payload.notifications : [];
        for (const item of items) {
          if (item?.id) seenIdsRef.current.add(item.id);
        }
        setNotifications(items.slice(0, MAX_HISTORY));
        setConnected(true);
      } catch {
        // Ignore malformed payloads
      }
    };

    const handleNotification = (event: MessageEvent) => {
      try {
        const item = JSON.parse(event.data) as AdminNotification;
        if (!item?.id || !item.type) return;
        if (seenIdsRef.current.has(item.id)) return;
        seenIdsRef.current.add(item.id);

        setNotifications((prev) => [item, ...prev.filter((x) => x.id !== item.id)].slice(0, MAX_HISTORY));
        setActiveAlerts((prev) => [item, ...prev.filter((x) => x.id !== item.id)].slice(0, MAX_VISIBLE_ALERTS));
        setUnreadCount((prev) => prev + 1);

        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
        if (item.type === 'order_created') {
          queryClient.invalidateQueries({ queryKey: ['orders'] });
          queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
        } else if (item.type === 'comment_created') {
          queryClient.invalidateQueries({ queryKey: ['blog-comments'] });
          queryClient.invalidateQueries({ queryKey: ['admin-blog-comments'] });
        }

        if (soundEnabledRef.current) {
          playNotificationChime(item.type);
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.addEventListener('init', handleInit as EventListener);
    source.addEventListener('notification', handleNotification as EventListener);

    return () => {
      setConnected(false);
      source.removeEventListener('init', handleInit as EventListener);
      source.removeEventListener('notification', handleNotification as EventListener);
      source.close();
    };
  }, [user, queryClient]);

  // Clear local notification cache when signed out
  useEffect(() => {
    if (!user) {
      seenIdsRef.current.clear();
      setNotifications([]);
      setActiveAlerts([]);
      setUnreadCount(0);
    }
  }, [user]);

  return (
    <LiveNotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        soundEnabled,
        connected,
        toggleSound,
        testSound,
        markAllRead,
        dismissAlert,
      }}
    >
      {children}
      {user && activeAlerts.length > 0 && (
        <div
          dir="rtl"
          aria-label="اعلان‌های آنی"
          className="fixed bottom-5 left-5 z-[60] no-print flex flex-col gap-2.5 w-[min(360px,calc(100vw-2.5rem))]"
        >
          {activeAlerts.map((item) => (
            <CornerAlertCard key={item.id} item={item} onDismiss={dismissAlert} />
          ))}
        </div>
      )}
    </LiveNotificationsContext.Provider>
  );
}

export function useLiveNotifications() {
  const ctx = useContext(LiveNotificationsContext);
  if (!ctx) {
    throw new Error('useLiveNotifications must be used inside LiveNotificationsProvider');
  }
  return ctx;
}

export function NotificationHeaderControls() {
  const { notifications, unreadCount, soundEnabled, toggleSound, testSound, markAllRead } =
    useLiveNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleToggleMenu = () => {
    unlockNotificationAudio();
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && unreadCount > 0) {
      markAllRead();
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={toggleSound}
        aria-label={soundEnabled ? 'قطع صدای اعلان‌ها' : 'فعال‌سازی صدای اعلان‌ها'}
        title={soundEnabled ? 'صدای اعلان‌ها فعال است (کلیک برای بی‌صدا)' : 'صدای اعلان‌ها خاموش است'}
        className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
          soundEnabled
            ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-teal-700 dark:hover:text-teal-300'
            : 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60'
        }`}
      >
        {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={handleToggleMenu}
        aria-label="اعلان‌های زنده"
        aria-expanded={open}
        title="اعلان‌های سفارش و دیدگاه‌های جدید"
        className="relative w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 flex items-center justify-center transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            aria-label={`${toPersianDigits(unreadCount)} اعلان خوانده‌نشده`}
            className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center leading-none tabular-nums"
          >
            {unreadCount > 99 ? '۹۹+' : toPersianDigits(unreadCount)}
          </span>
        )}
      </button>

      {open && (
        <div
          dir="rtl"
          className="absolute left-0 top-11 z-50 w-[min(360px,calc(100vw-2rem))] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl shadow-slate-900/15 dark:shadow-black/50 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">اعلان‌های زنده</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={testSound}
                className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
              >
                تست صدا
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>خواندن همه</span>
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                اعلان جدیدی ثبت نشده است.
              </div>
            ) : (
              notifications.map((item) => {
                const isOrder = item.type === 'order_created';
                return (
                  <Link
                    key={item.id}
                    to={item.href}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <div
                      className={`shrink-0 mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center ${
                        isOrder
                          ? 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {isOrder ? <ShoppingBag className="w-4 h-4" /> : <MessageSquareText className="w-4 h-4" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-50 truncate">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {item.message}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                        <span>{formatJalaliDateTime(item.created_at)}</span>
                        {isOrder && (
                          <>
                            <span aria-hidden="true">•</span>
                            <span className="text-teal-700 dark:text-teal-300 font-medium">
                              {formatMoneyRial(item.total_rial, 'toman')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
