import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Button, Input, Select, Surface } from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatNumber } from '../../lib/money';

export type LiveLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LiveLogSource = 'audit' | 'http' | 'security' | 'system';

export interface LiveSystemLogItem {
  id: string;
  ts: string;
  level: LiveLogLevel;
  source: LiveLogSource;
  event: string;
  message: string;
  actor: string | null;
  request_id: string | null;
  method: string | null;
  path: string | null;
  status_code: number | null;
  duration_ms: number | null;
  ip: string | null;
  meta: Record<string, unknown>;
}

export interface LiveLogStats {
  buffered_total: number;
  error_count: number;
  warn_count: number;
  security_count: number;
  active_subscribers: number;
}

interface LiveSystemLogsPanelProps {
  persianDigits: boolean;
  onAuditEventReceived?: () => void;
}

type StreamConnectionState = 'connecting' | 'connected' | 'paused' | 'reconnecting' | 'unsupported';

const LEVEL_META: Record<LiveLogLevel, { label: string; textCls: string; dotCls: string }> = {
  error: {
    label: 'خطا',
    textCls: 'text-red-700 dark:text-red-400',
    dotCls: 'bg-red-600 dark:bg-red-400',
  },
  warn: {
    label: 'هشدار',
    textCls: 'text-amber-700 dark:text-amber-400',
    dotCls: 'bg-amber-600 dark:bg-amber-400',
  },
  info: {
    label: 'اطلاعات',
    textCls: 'text-teal-700 dark:text-teal-400',
    dotCls: 'bg-teal-600 dark:bg-teal-400',
  },
  debug: {
    label: 'اشکال‌زدایی',
    textCls: 'text-slate-500 dark:text-slate-400',
    dotCls: 'bg-slate-400 dark:bg-slate-500',
  },
};

const SOURCE_LABELS: Record<LiveLogSource, string> = {
  security: 'امنیت',
  audit: 'ممیزی',
  http: 'HTTP',
  system: 'سیستم',
};

const MAX_DISPLAY_LOGS = 250;

function mergeDeduplicatedLogs(existing: LiveSystemLogItem[], incoming: LiveSystemLogItem[]): LiveSystemLogItem[] {
  const map = new Map<string, LiveSystemLogItem>();
  for (const item of incoming) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of existing) {
    if (item && item.id && !map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  const list = Array.from(map.values());
  list.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  return list.slice(0, MAX_DISPLAY_LOGS);
}

export function LiveSystemLogsPanel({ persianDigits, onAuditEventReceived }: LiveSystemLogsPanelProps) {
  const [logs, setLogs] = useState<LiveSystemLogItem[]>([]);
  const [connectionState, setConnectionState] = useState<StreamConnectionState>('connecting');
  const [isPaused, setIsPaused] = useState(false);
  const [queuedWhilePaused, setQueuedWhilePaused] = useState(0);
  const [levelFilter, setLevelFilter] = useState<'all' | LiveLogLevel>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | LiveLogSource>('all');
  const [searchText, setSearchText] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const onAuditRef = useRef(onAuditEventReceived);
  onAuditRef.current = onAuditEventReceived;

  const fetchSnapshot = useCallback(async () => {
    setSnapshotLoading(true);
    try {
      const res = await apiFetch<{ data: { logs: LiveSystemLogItem[]; stats: LiveLogStats } }>(
        '/api/v1/admin/audit-logs/live-snapshot?limit=120',
      );
      setLogs((prev) => mergeDeduplicatedLogs(prev, res.data.logs || []));
      setStreamError(null);
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : 'خطا در دریافت وضعیت لاگ‌های زنده');
    } finally {
      setSnapshotLoading(false);
    }
  }, []);

  const connectStream = useCallback(() => {
    if (typeof EventSource === 'undefined') {
      setConnectionState('unsupported');
      void fetchSnapshot();
      return () => {};
    }

    setConnectionState(isPausedRef.current ? 'paused' : 'connecting');
    setStreamError(null);

    const es = new EventSource('/api/v1/admin/audit-logs/stream', { withCredentials: true });

    const handleInit = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as { logs?: LiveSystemLogItem[] };
        if (Array.isArray(parsed.logs)) {
          setLogs((prev) => mergeDeduplicatedLogs(prev, parsed.logs!));
        }
        setConnectionState(isPausedRef.current ? 'paused' : 'connected');
        setStreamError(null);
      } catch {
        // Ignore malformed init chunk safely
      }
    };

    const handleSystemLog = (ev: MessageEvent) => {
      try {
        const item = JSON.parse(ev.data) as LiveSystemLogItem;
        if (!item?.id) return;
        if (isPausedRef.current) {
          setQueuedWhilePaused((c) => c + 1);
          return;
        }
        setLogs((prev) => mergeDeduplicatedLogs(prev, [item]));
      } catch {
        // Ignore malformed payload safely
      }
    };

    const handleAuditEvent = () => {
      onAuditRef.current?.();
    };

    es.onopen = () => {
      setConnectionState(isPausedRef.current ? 'paused' : 'connected');
      setStreamError(null);
    };

    es.addEventListener('init', handleInit as EventListener);
    es.addEventListener('system_log', handleSystemLog as EventListener);
    es.addEventListener('audit_event', handleAuditEvent as EventListener);

    es.onerror = () => {
      setConnectionState((cur) => (cur === 'paused' ? 'paused' : 'reconnecting'));
    };

    return () => {
      es.removeEventListener('init', handleInit as EventListener);
      es.removeEventListener('system_log', handleSystemLog as EventListener);
      es.removeEventListener('audit_event', handleAuditEvent as EventListener);
      es.close();
    };
  }, [fetchSnapshot]);

  useEffect(() => {
    const cleanup = connectStream();
    return cleanup;
  }, [connectStream]);

  const handleTogglePause = () => {
    if (isPaused) {
      setIsPaused(false);
      setQueuedWhilePaused(0);
      setConnectionState('connected');
      void fetchSnapshot();
    } else {
      setIsPaused(true);
      setConnectionState('paused');
    }
  };

  const filteredLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return logs.filter((item) => {
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (!q) return true;
      const haystack = [
        item.event,
        item.message,
        item.actor || '',
        item.path || '',
        item.request_id || '',
        item.ip || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [logs, levelFilter, sourceFilter, searchText]);

  const summary = useMemo(() => {
    let errors = 0;
    let warns = 0;
    let security = 0;
    for (const l of logs) {
      if (l.level === 'error') errors += 1;
      else if (l.level === 'warn') warns += 1;
      if (l.source === 'security') security += 1;
    }
    return { total: logs.length, errors, warns, security };
  }, [logs]);

  const statusMeta =
    connectionState === 'connected' && !isPaused
      ? { label: 'متصل · پخش زنده', dotCls: 'bg-emerald-500 animate-pulse', textCls: 'text-emerald-700 dark:text-emerald-400' }
      : connectionState === 'paused'
        ? { label: 'پخش متوقف‌شده', dotCls: 'bg-amber-500', textCls: 'text-amber-700 dark:text-amber-400' }
        : connectionState === 'reconnecting'
          ? { label: 'در حال اتصال مجدد...', dotCls: 'bg-amber-500 animate-pulse', textCls: 'text-amber-700 dark:text-amber-400' }
          : connectionState === 'unsupported'
            ? { label: 'حالت اسنپ‌شات', dotCls: 'bg-slate-400', textCls: 'text-slate-600 dark:text-slate-300' }
            : { label: 'در حال اتصال...', dotCls: 'bg-teal-500 animate-pulse', textCls: 'text-teal-700 dark:text-teal-400' };

  return (
    <Surface className="overflow-hidden">
      {/* Header + Live Stream Controls */}
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                مانیتورینگ زنده و لاگ‌های سیستمی
              </h2>
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusMeta.textCls}`} role="status">
                <span className={`w-2 h-2 rounded-full ${statusMeta.dotCls}`} aria-hidden="true" />
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              رصد بلادرنگ درخواست‌های HTTP، رخدادهای امنیتی، خطاهای سرور و رویدادهای ممیزی با پالایش اطلاعات محرمانه
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={handleTogglePause}>
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  ادامه جریان
                  {queuedWhilePaused > 0 && (
                    <span className="tabular-nums text-teal-700 dark:text-teal-300">
                      ({formatNumber(queuedWhilePaused, persianDigits)} جدید)
                    </span>
                  )}
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  توقف موقت
                </>
              )}
            </Button>
            <Button type="button" size="sm" variant="secondary" loading={snapshotLoading} onClick={() => void fetchSnapshot()}>
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              همگام‌سازی
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setLogs([]);
                setQueuedWhilePaused(0);
                setExpandedId(null);
              }}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              پاک کردن نمایش
            </Button>
          </div>
        </div>

        {/* Unboxed Telemetry Counts (Single Elevation, Tabular Figures) */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">رویدادهای بافر:</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatNumber(summary.total, persianDigits)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">رخدادهای امنیتی:</span>
            <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
              {formatNumber(summary.security, persianDigits)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">هشدارها:</span>
            <span className="font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
              {formatNumber(summary.warns, persianDigits)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">خطاها:</span>
            <span className="font-semibold text-red-700 dark:text-red-400 tabular-nums">
              {formatNumber(summary.errors, persianDigits)}
            </span>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="جستجو در مسیر، رویداد، شناسه پیگیری یا عامل..."
            aria-label="جستجو در لاگ‌های زنده"
            className="sm:col-span-2 min-h-[36px] text-xs"
          />
          <Select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | LiveLogSource)}
            aria-label="فیلتر منبع لاگ"
            className="min-h-[36px] text-xs"
          >
            <option value="all">همه منابع</option>
            <option value="security">امنیت و دسترسی</option>
            <option value="audit">رویدادهای ممیزی</option>
            <option value="http">درخواست‌های HTTP</option>
            <option value="system">سیستم و خطاها</option>
          </Select>
          <Select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as 'all' | LiveLogLevel)}
            aria-label="فیلتر سطح لاگ"
            className="min-h-[36px] text-xs"
          >
            <option value="all">همه سطوح</option>
            <option value="error">فقط خطا (Error)</option>
            <option value="warn">فقط هشدار (Warn)</option>
            <option value="info">فقط اطلاعات (Info)</option>
          </Select>
        </div>

        {streamError && (
          <p className="text-xs text-red-600 dark:text-red-400" role="alert">
            {streamError}
          </p>
        )}
      </div>

      {/* Live Stream Console Feed */}
      <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 bg-slate-50/40 dark:bg-slate-950/60">
        {!filteredLogs.length ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            {logs.length === 0
              ? 'در حال انتظار برای رویدادهای زنده سیستم... هر درخواست یا عملیات جدید به‌صورت خودکار اینجا ثبت می‌شود.'
              : 'موردی مطابق با فیلترهای انتخاب‌شده یافت نشد.'}
          </div>
        ) : (
          filteredLogs.map((entry) => {
            const lvl = LEVEL_META[entry.level] || LEVEL_META.info;
            const isExpanded = expandedId === entry.id;
            const hasMeta = entry.meta && Object.keys(entry.meta).length > 0;
            return (
              <div key={entry.id} className="px-4 py-2.5 text-xs hover:bg-white dark:hover:bg-slate-900/70 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 font-medium shrink-0">
                      <span className={`w-1.5 h-1.5 rounded-full ${lvl.dotCls}`} aria-hidden="true" />
                      <span className={lvl.textCls}>{lvl.label}</span>
                    </span>
                    <span className="text-slate-400 dark:text-slate-600">·</span>
                    <span className="font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300 shrink-0">
                      {SOURCE_LABELS[entry.source] || entry.source}
                    </span>
                    <span className="text-slate-400 dark:text-slate-600">·</span>
                    <span className="font-mono text-slate-900 dark:text-slate-100 font-medium break-all" dir="ltr">
                      {entry.message}
                    </span>
                    {entry.actor && (
                      <>
                        <span className="text-slate-400 dark:text-slate-600">·</span>
                        <span className="text-slate-600 dark:text-slate-400 truncate max-w-[200px]" dir="ltr">
                          {entry.actor}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {entry.request_id && (
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                        {entry.request_id}
                      </span>
                    )}
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatJalaliDateTime(entry.ts, persianDigits)}
                    </span>
                    {hasMeta && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        aria-expanded={isExpanded}
                      >
                        جزئیات
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && hasMeta && (
                  <pre
                    dir="ltr"
                    className="mt-2 p-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto"
                  >
                    {JSON.stringify(entry.meta, null, 2)}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </Surface>
  );
}
