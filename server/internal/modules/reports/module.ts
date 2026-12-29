import { toGregorian, toJalaali } from 'jalaali-js';
import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { buildCsvDocument } from '../../platform/csv.ts';
import { Errors } from '../../platform/errors.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import {
  FUNNEL_STAGE_META,
  FUNNEL_STAGE_ORDER,
  FunnelTracker,
  type ConversionFunnelReport,
  type ConversionFunnelStage,
  type FunnelStageKey,
} from './funnel.ts';

const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

const JALALI_WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const JALALI_SEASONS = [
  { quarter: 1, name: 'بهار', monthsLabel: 'فروردین تا خرداد' },
  { quarter: 2, name: 'تابستان', monthsLabel: 'تیر تا شهریور' },
  { quarter: 3, name: 'پاییز', monthsLabel: 'مهر تا آذر' },
  { quarter: 4, name: 'زمستان', monthsLabel: 'دی تا اسفند' },
] as const;
const TEHRAN_OFFSET_MS = 210 * 60 * 1000;

export type JalaliRangePreset = 'today' | 'this_week' | 'this_month' | 'this_year' | 'custom';
export type ReportGroupBy = 'hour' | 'day' | 'week' | 'month' | 'quarter';
export type FunnelRangePreset = 'today' | 'this_month' | 'last_3_months';

export interface RevenueAnalysisRow {
  key: string;
  label: string;
  short_label: string;
  period_months_label?: string;
  orders_count: number;
  paid_orders_count: number;
  gross_revenue_rial: number;
  refunded_rial: number;
  revenue_rial: number;
  avg_order_value_rial: number;
  share_percent: number;
  growth_percent: number | null;
}

export interface RevenueAnalysisReport {
  monthly: RevenueAnalysisRow[];
  quarterly: RevenueAnalysisRow[];
}

export interface ResolvedJalaliPeriod {
  preset: JalaliRangePreset;
  label: string;
  fromIso: string;
  toIso: string;
  prevFromIso: string;
  prevToIso: string;
  autoGroupBy: 'hour' | 'day' | 'week' | 'month';
}

function toTehranDateParts(iso: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  weekdaySat0: number;
  jy: number;
  jm: number;
  jd: number;
} {
  const d = new Date(iso);
  // Asia/Tehran is UTC+03:30 year-round
  const tehran = new Date(d.getTime() + TEHRAN_OFFSET_MS);
  const gy = tehran.getUTCFullYear();
  const gm = tehran.getUTCMonth() + 1;
  const gd = tehran.getUTCDate();
  const hour = tehran.getUTCHours();
  const jsDay = tehran.getUTCDay(); // 0=Sun..6=Sat
  const weekdaySat0 = (jsDay + 1) % 7; // 0=Sat..6=Fri
  const j = toJalaali(gy, gm, gd);
  return { year: gy, month: gm, day: gd, hour, weekdaySat0, jy: j.jy, jm: j.jm, jd: j.jd };
}

function jalaliStartOfDayUtcMs(jy: number, jm: number, jd: number): number {
  const g = toGregorian(jy, jm, jd);
  return Date.UTC(g.gy, g.gm - 1, g.gd, 0, 0, 0, 0) - TEHRAN_OFFSET_MS;
}

function jalaliEndOfDayUtcMs(jy: number, jm: number, jd: number): number {
  const g = toGregorian(jy, jm, jd);
  return Date.UTC(g.gy, g.gm - 1, g.gd, 23, 59, 59, 999) - TEHRAN_OFFSET_MS;
}

function resolveJalaliPeriod(
  preset: JalaliRangePreset,
  now: Date,
  customFrom?: string,
  customTo?: string,
): ResolvedJalaliPeriod {
  const nowParts = toTehranDateParts(now.toISOString());
  const todayStartMs = jalaliStartOfDayUtcMs(nowParts.jy, nowParts.jm, nowParts.jd);
  const todayEndMs = jalaliEndOfDayUtcMs(nowParts.jy, nowParts.jm, nowParts.jd);

  if (preset === 'today') {
    const prevStartMs = todayStartMs - 86400 * 1000;
    const prevEndMs = todayStartMs - 1;
    return {
      preset,
      label: `امروز (${nowParts.jd} ${JALALI_MONTHS[nowParts.jm - 1]} ${nowParts.jy})`,
      fromIso: new Date(todayStartMs).toISOString(),
      toIso: new Date(todayEndMs).toISOString(),
      prevFromIso: new Date(prevStartMs).toISOString(),
      prevToIso: new Date(prevEndMs).toISOString(),
      autoGroupBy: 'hour',
    };
  }

  if (preset === 'this_week') {
    const weekStartMs = todayStartMs - nowParts.weekdaySat0 * 86400 * 1000;
    const weekEndMs = todayEndMs;
    const prevStartMs = weekStartMs - 7 * 86400 * 1000;
    const prevEndMs = weekStartMs - 1;
    const startP = toTehranDateParts(new Date(weekStartMs).toISOString());
    return {
      preset,
      label: `این هفته (از ${startP.jd} ${JALALI_MONTHS[startP.jm - 1]})`,
      fromIso: new Date(weekStartMs).toISOString(),
      toIso: new Date(weekEndMs).toISOString(),
      prevFromIso: new Date(prevStartMs).toISOString(),
      prevToIso: new Date(prevEndMs).toISOString(),
      autoGroupBy: 'day',
    };
  }

  if (preset === 'this_month') {
    const monthStartMs = jalaliStartOfDayUtcMs(nowParts.jy, nowParts.jm, 1);
    const prevYm = nowParts.jm === 1 ? { jy: nowParts.jy - 1, jm: 12 } : { jy: nowParts.jy, jm: nowParts.jm - 1 };
    const prevStartMs = jalaliStartOfDayUtcMs(prevYm.jy, prevYm.jm, 1);
    const prevEndMs = monthStartMs - 1;
    return {
      preset,
      label: `${JALALI_MONTHS[nowParts.jm - 1]} ${nowParts.jy}`,
      fromIso: new Date(monthStartMs).toISOString(),
      toIso: new Date(todayEndMs).toISOString(),
      prevFromIso: new Date(prevStartMs).toISOString(),
      prevToIso: new Date(prevEndMs).toISOString(),
      autoGroupBy: 'day',
    };
  }

  if (preset === 'custom' && customFrom && customTo) {
    const rawFrom = new Date(customFrom);
    const rawTo = new Date(customTo);
    if (!Number.isNaN(rawFrom.getTime()) && !Number.isNaN(rawTo.getTime())) {
      const fromP = toTehranDateParts((rawFrom <= rawTo ? rawFrom : rawTo).toISOString());
      const toP = toTehranDateParts((rawFrom <= rawTo ? rawTo : rawFrom).toISOString());
      const fromMs = jalaliStartOfDayUtcMs(fromP.jy, fromP.jm, fromP.jd);
      const toMs = jalaliEndOfDayUtcMs(toP.jy, toP.jm, toP.jd);
      const spanMs = Math.max(86400 * 1000, Math.min(730 * 86400 * 1000, toMs - fromMs + 1));
      const clampedFromMs = toMs - spanMs + 1;
      const clampedFromP = toTehranDateParts(new Date(clampedFromMs).toISOString());
      const prevEndMs = clampedFromMs - 1;
      const prevStartMs = clampedFromMs - spanMs;
      const daysSpan = Math.round(spanMs / (86400 * 1000));
      const autoGroupBy: 'hour' | 'day' | 'week' | 'month' =
        daysSpan <= 1 ? 'hour' : daysSpan <= 45 ? 'day' : daysSpan <= 120 ? 'week' : 'month';
      const fLabel = `${clampedFromP.jy}/${String(clampedFromP.jm).padStart(2, '0')}/${String(clampedFromP.jd).padStart(2, '0')}`;
      const tLabel = `${toP.jy}/${String(toP.jm).padStart(2, '0')}/${String(toP.jd).padStart(2, '0')}`;
      return {
        preset: 'custom',
        label: fLabel === tLabel ? fLabel : `${fLabel} تا ${tLabel}`,
        fromIso: new Date(clampedFromMs).toISOString(),
        toIso: new Date(toMs).toISOString(),
        prevFromIso: new Date(prevStartMs).toISOString(),
        prevToIso: new Date(prevEndMs).toISOString(),
        autoGroupBy,
      };
    }
  }

  // Default: this_year (from 1 Farvardin of current Jalali year through end of today)
  const yearStartMs = jalaliStartOfDayUtcMs(nowParts.jy, 1, 1);
  const prevYearStartMs = jalaliStartOfDayUtcMs(nowParts.jy - 1, 1, 1);
  const prevYearEndMs = yearStartMs - 1;
  return {
    preset: 'this_year',
    label: `امسال (${nowParts.jy})`,
    fromIso: new Date(yearStartMs).toISOString(),
    toIso: new Date(todayEndMs).toISOString(),
    prevFromIso: new Date(prevYearStartMs).toISOString(),
    prevToIso: new Date(prevYearEndMs).toISOString(),
    autoGroupBy: 'month',
  };
}

function resolveFunnelRangePeriod(
  range: FunnelRangePreset,
  now: Date,
): { range: FunnelRangePreset; label: string; fromIso: string; toIso: string } {
  const nowParts = toTehranDateParts(now.toISOString());
  const todayEndMs = jalaliEndOfDayUtcMs(nowParts.jy, nowParts.jm, nowParts.jd);

  if (range === 'today') {
    const todayStartMs = jalaliStartOfDayUtcMs(nowParts.jy, nowParts.jm, nowParts.jd);
    return {
      range,
      label: `امروز (${nowParts.jd} ${JALALI_MONTHS[nowParts.jm - 1]} ${nowParts.jy})`,
      fromIso: new Date(todayStartMs).toISOString(),
      toIso: new Date(todayEndMs).toISOString(),
    };
  }

  if (range === 'this_month') {
    const monthStartMs = jalaliStartOfDayUtcMs(nowParts.jy, nowParts.jm, 1);
    return {
      range,
      label: `${JALALI_MONTHS[nowParts.jm - 1]} ${nowParts.jy}`,
      fromIso: new Date(monthStartMs).toISOString(),
      toIso: new Date(todayEndMs).toISOString(),
    };
  }

  // last_3_months: 3 continuous Jalali months ending in current month
  let startMonth = nowParts.jm - 2;
  let startYear = nowParts.jy;
  while (startMonth <= 0) {
    startMonth += 12;
    startYear -= 1;
  }
  const startMs = jalaliStartOfDayUtcMs(startYear, startMonth, 1);
  return {
    range: 'last_3_months',
    label: `۳ ماه اخیر (${JALALI_MONTHS[startMonth - 1]} تا ${JALALI_MONTHS[nowParts.jm - 1]} ${nowParts.jy})`,
    fromIso: new Date(startMs).toISOString(),
    toIso: new Date(todayEndMs).toISOString(),
  };
}

function getBucketKey(
  iso: string,
  groupBy: ReportGroupBy,
  calendar: 'jalali' | 'gregorian',
): { key: string; label: string; short_label: string } {
  const p = toTehranDateParts(iso);
  if (groupBy === 'hour') {
    const hh = String(p.hour).padStart(2, '0');
    const key = `${p.jy}-${String(p.jm).padStart(2, '0')}-${String(p.jd).padStart(2, '0')}-H${hh}`;
    return { key, label: `ساعت ${hh}:00 — ${p.jd} ${JALALI_MONTHS[p.jm - 1]}`, short_label: `${hh}:00` };
  }
  if (calendar === 'jalali') {
    if (groupBy === 'quarter') {
      const q = Math.floor((p.jm - 1) / 3) + 1;
      const season = JALALI_SEASONS[q - 1];
      const key = `${p.jy}-Q${q}`;
      return {
        key,
        label: `${season.name} ${p.jy} (فصل ${q})`,
        short_label: `${season.name} ${p.jy}`,
      };
    }
    if (groupBy === 'month') {
      const key = `${p.jy}-${String(p.jm).padStart(2, '0')}`;
      return { key, label: `${JALALI_MONTHS[p.jm - 1]} ${p.jy}`, short_label: JALALI_MONTHS[p.jm - 1] };
    }
    if (groupBy === 'week') {
      const weekNum = Math.ceil(p.jd / 7);
      const key = `${p.jy}-${String(p.jm).padStart(2, '0')}-W${weekNum}`;
      return {
        key,
        label: `هفته ${weekNum} ${JALALI_MONTHS[p.jm - 1]}`,
        short_label: `ه${weekNum} ${JALALI_MONTHS[p.jm - 1]}`,
      };
    }
    const key = `${p.jy}-${String(p.jm).padStart(2, '0')}-${String(p.jd).padStart(2, '0')}`;
    return {
      key,
      label: `${p.jd} ${JALALI_MONTHS[p.jm - 1]} ${p.jy}`,
      short_label: `${p.jd} ${JALALI_MONTHS[p.jm - 1]}`,
    };
  }
  if (groupBy === 'quarter') {
    const q = Math.floor((p.month - 1) / 3) + 1;
    const key = `${p.year}-Q${q}`;
    return { key, label: `${p.year} Q${q}`, short_label: `Q${q}` };
  }
  if (groupBy === 'month') {
    const key = `${p.year}-${String(p.month).padStart(2, '0')}`;
    return { key, label: key, short_label: key };
  }
  const key = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  return { key, label: key, short_label: key };
}

function summarizeOrderRows(
  rows: Array<{ customer_id: string; status: string; total_rial: number; refunded_rial: number }>,
) {
  let netRevenueRial = 0;
  let paidRevenueRial = 0;
  let paidOrdersCount = 0;
  let activeOrdersCount = 0;
  const customers = new Set<string>();

  for (const o of rows) {
    if (o.status === 'cancelled' || o.status === 'failed') continue;
    activeOrdersCount += 1;
    customers.add(o.customer_id);
    const net = Math.max(0, o.total_rial - o.refunded_rial);
    if (o.status === 'processing' || o.status === 'completed' || o.status === 'refunded') {
      netRevenueRial += net;
    }
    if (o.status === 'processing' || o.status === 'completed') {
      paidRevenueRial += net;
      paidOrdersCount += 1;
    }
  }

  const avgOrderValueRial = paidOrdersCount > 0 ? Math.round(paidRevenueRial / paidOrdersCount) : 0;
  return {
    netRevenueRial,
    activeOrdersCount,
    paidOrdersCount,
    avgOrderValueRial,
    uniqueCustomers: customers.size,
  };
}

function calcGrowth(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Number((((cur - prev) / prev) * 100).toFixed(1));
}

function buildContinuousBuckets(
  fromIso: string,
  toIso: string,
  groupBy: ReportGroupBy,
  calendar: 'jalali' | 'gregorian',
  isThisWeek: boolean,
) {
  const buckets = new Map<string, { key: string; label: string; short_label: string; orders_count: number; revenue_rial: number }>();
  const startMs = new Date(fromIso).getTime();
  const endMs = new Date(toIso).getTime();

  if (groupBy === 'hour') {
    const startP = toTehranDateParts(fromIso);
    const baseMs = jalaliStartOfDayUtcMs(startP.jy, startP.jm, startP.jd);
    for (let h = 0; h < 24; h++) {
      const hh = String(h).padStart(2, '0');
      const key = `${startP.jy}-${String(startP.jm).padStart(2, '0')}-${String(startP.jd).padStart(2, '0')}-H${hh}`;
      buckets.set(key, {
        key,
        label: `ساعت ${hh}:00 — ${startP.jd} ${JALALI_MONTHS[startP.jm - 1]}`,
        short_label: `${hh}:00`,
        orders_count: 0,
        revenue_rial: 0,
      });
      void baseMs;
    }
    return buckets;
  }

  if (groupBy === 'quarter' && calendar === 'jalali') {
    const startP = toTehranDateParts(fromIso);
    const endP = toTehranDateParts(toIso);
    let y = startP.jy;
    let q = Math.floor((startP.jm - 1) / 3) + 1;
    const endQ = Math.floor((endP.jm - 1) / 3) + 1;
    let guard = 0;
    while ((y < endP.jy || (y === endP.jy && q <= endQ)) && guard < 16) {
      const season = JALALI_SEASONS[q - 1];
      const key = `${y}-Q${q}`;
      buckets.set(key, {
        key,
        label: `${season.name} ${y} (فصل ${q})`,
        short_label: `${season.name} ${y}`,
        orders_count: 0,
        revenue_rial: 0,
      });
      q += 1;
      if (q > 4) {
        q = 1;
        y += 1;
      }
      guard++;
    }
    return buckets;
  }

  if (groupBy === 'month' && calendar === 'jalali') {
    const startP = toTehranDateParts(fromIso);
    const endP = toTehranDateParts(toIso);
    let y = startP.jy;
    let m = startP.jm;
    let guard = 0;
    while ((y < endP.jy || (y === endP.jy && m <= endP.jm)) && guard < 36) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      buckets.set(key, {
        key,
        label: `${JALALI_MONTHS[m - 1]} ${y}`,
        short_label: JALALI_MONTHS[m - 1],
        orders_count: 0,
        revenue_rial: 0,
      });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard++;
    }
    return buckets;
  }

  if (groupBy === 'day' && calendar === 'jalali') {
    const daysCount = Math.min(92, Math.max(1, Math.ceil((endMs - startMs + 1) / (86400 * 1000))));
    for (let i = 0; i < daysCount; i++) {
      const dIso = new Date(startMs + i * 86400 * 1000).toISOString();
      const p = toTehranDateParts(dIso);
      const key = `${p.jy}-${String(p.jm).padStart(2, '0')}-${String(p.jd).padStart(2, '0')}`;
      if (!buckets.has(key)) {
        buckets.set(key, {
          key,
          label: `${JALALI_WEEKDAYS[p.weekdaySat0]} ${p.jd} ${JALALI_MONTHS[p.jm - 1]}`,
          short_label: isThisWeek ? JALALI_WEEKDAYS[p.weekdaySat0] : `${p.jd} ${JALALI_MONTHS[p.jm - 1]}`,
          orders_count: 0,
          revenue_rial: 0,
        });
      }
    }
  }

  return buckets;
}

export class ReportsService {
  private readonly db: AppDatabase;
  private readonly clock: Clock;
  constructor(db: AppDatabase, clock: Clock) {
    this.db = db;
    this.clock = clock;
  }

  getConversionFunnel(fromIso: string, toIso: string): ConversionFunnelReport {
    const rawRows = this.db.all<{ stage: FunnelStageKey; cnt: number }>(
      `SELECT stage, COUNT(*) AS cnt
       FROM store_funnel_events
       WHERE created_at >= ? AND created_at <= ?
       GROUP BY stage`,
      fromIso,
      toIso,
    );
    const stageMap = new Map<FunnelStageKey, number>();
    for (const r of rawRows) {
      stageMap.set(r.stage, Number(r.cnt || 0));
    }

    const ordersCount =
      this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM orders WHERE created_at >= ? AND created_at <= ?`,
        fromIso,
        toIso,
      )?.cnt ?? 0;

    const paidOrdersCount =
      this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt
         FROM orders
         WHERE status IN ('processing', 'completed', 'refunded')
           AND COALESCE(paid_at, created_at) >= ?
           AND COALESCE(paid_at, created_at) <= ?`,
        fromIso,
        toIso,
      )?.cnt ?? 0;

    const paidCount = Math.max(stageMap.get('payment_completed') ?? 0, paidOrdersCount);
    const checkoutCount = Math.max(stageMap.get('checkout_started') ?? 0, ordersCount, paidCount);
    const cartCount = stageMap.get('add_to_cart') ?? 0;
    const viewCount = stageMap.get('product_view') ?? 0;

    const rawCounts: Record<FunnelStageKey, number> = {
      product_view: viewCount,
      add_to_cart: cartCount,
      checkout_started: checkoutCount,
      payment_completed: paidCount,
    };

    const topCount = viewCount;
    const stages: ConversionFunnelStage[] = FUNNEL_STAGE_ORDER.map((key, idx) => {
      const count = rawCounts[key];
      const meta = FUNNEL_STAGE_META[key];
      const prevCount = idx === 0 ? count : rawCounts[FUNNEL_STAGE_ORDER[idx - 1]];

      const percentOfTop =
        topCount > 0 ? Math.min(100, Number(((count / topCount) * 100).toFixed(1))) : 0;

      let conversionFromPrev = 0;
      if (idx === 0) {
        conversionFromPrev = count > 0 ? 100 : 0;
      } else if (prevCount > 0) {
        conversionFromPrev = Math.min(100, Number(((count / prevCount) * 100).toFixed(1)));
      }

      const dropoffCount = idx === 0 ? 0 : Math.max(0, prevCount - count);
      const dropoffPercent =
        idx === 0 || prevCount <= 0 ? 0 : Number(Math.max(0, 100 - conversionFromPrev).toFixed(1));

      return {
        key,
        label: meta.label,
        description: meta.description,
        count,
        percent_of_top: percentOfTop,
        conversion_from_prev_percent: conversionFromPrev,
        dropoff_percent: dropoffPercent,
        dropoff_count: dropoffCount,
      };
    });

    const overallConversion =
      topCount > 0 ? Math.min(100, Number(((paidCount / topCount) * 100).toFixed(1))) : 0;
    const cartAbandonment =
      cartCount > 0 ? Math.max(0, Number((((cartCount - paidCount) / cartCount) * 100).toFixed(1))) : 0;

    return {
      stages,
      overall_conversion_percent: overallConversion,
      view_to_cart_percent: stages[1]?.conversion_from_prev_percent ?? 0,
      cart_to_checkout_percent: stages[2]?.conversion_from_prev_percent ?? 0,
      checkout_to_payment_percent: stages[3]?.conversion_from_prev_percent ?? 0,
      cart_abandonment_percent: cartAbandonment,
    };
  }

  getConversionFunnelByRange(range: FunnelRangePreset) {
    const resolved = resolveFunnelRangePeriod(range, this.clock.now());
    const funnel = this.getConversionFunnel(resolved.fromIso, resolved.toIso);
    return {
      range: resolved.range,
      label: resolved.label,
      from_iso: resolved.fromIso,
      to_iso: resolved.toIso,
      funnel,
    };
  }

  getMonthlySalesSeries(monthsCount = 6) {
    const safeMonths = Math.min(24, Math.max(1, Math.round(monthsCount)));
    const now = this.clock.now();
    const nowParts = toTehranDateParts(now.toISOString());

    const entries: Array<{ key: string; label: string; short_label: string; jy: number; jm: number }> = [];
    for (let offset = safeMonths - 1; offset >= 0; offset--) {
      let m = nowParts.jm - offset;
      let y = nowParts.jy;
      while (m <= 0) {
        m += 12;
        y -= 1;
      }
      entries.push({
        key: `${y}-${String(m).padStart(2, '0')}`,
        label: `${JALALI_MONTHS[m - 1]} ${y}`,
        short_label: JALALI_MONTHS[m - 1],
        jy: y,
        jm: m,
      });
    }

    const first = entries[0];
    const firstGreg = toGregorian(first.jy, first.jm, 1);
    const sinceIso = new Date(Date.UTC(firstGreg.gy, firstGreg.gm - 1, firstGreg.gd) - TEHRAN_OFFSET_MS).toISOString();

    const buckets = new Map<string, { key: string; label: string; short_label: string; orders_count: number; revenue_rial: number }>();
    for (const e of entries) {
      buckets.set(e.key, {
        key: e.key,
        label: e.label,
        short_label: e.short_label,
        orders_count: 0,
        revenue_rial: 0,
      });
    }

    const orders = this.db.all<{ id: string; status: string; total_rial: number; refunded_rial: number; created_at: string }>(
      `SELECT id, status, total_rial, refunded_rial, created_at FROM orders WHERE created_at >= ? ORDER BY created_at ASC`,
      sinceIso,
    );

    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'failed') continue;
      const p = toTehranDateParts(o.created_at);
      const key = `${p.jy}-${String(p.jm).padStart(2, '0')}`;
      const cur = buckets.get(key);
      if (!cur) continue;
      cur.orders_count += 1;
      if (o.status === 'processing' || o.status === 'completed' || o.status === 'refunded') {
        cur.revenue_rial += Math.max(0, o.total_rial - o.refunded_rial);
      }
    }

    return Array.from(buckets.values());
  }

  getRevenueAnalysis(options?: { monthsCount?: number; quartersCount?: number; untilIso?: string }): RevenueAnalysisReport {
    const safeMonths = Math.min(24, Math.max(3, Math.round(options?.monthsCount ?? 12)));
    const safeQuarters = Math.min(8, Math.max(2, Math.round(options?.quartersCount ?? 4)));
    const endIso = options?.untilIso ?? this.clock.now().toISOString();
    const endParts = toTehranDateParts(endIso);

    type BucketEntry = {
      key: string;
      label: string;
      short_label: string;
      period_months_label?: string;
      jy: number;
      startMonth: number;
      orders_count: number;
      paid_orders_count: number;
      gross_revenue_rial: number;
      refunded_rial: number;
      revenue_rial: number;
    };

    const monthEntries: BucketEntry[] = [];
    for (let offset = safeMonths - 1; offset >= 0; offset--) {
      let m = endParts.jm - offset;
      let y = endParts.jy;
      while (m <= 0) {
        m += 12;
        y -= 1;
      }
      monthEntries.push({
        key: `${y}-${String(m).padStart(2, '0')}`,
        label: `${JALALI_MONTHS[m - 1]} ${y}`,
        short_label: JALALI_MONTHS[m - 1],
        jy: y,
        startMonth: m,
        orders_count: 0,
        paid_orders_count: 0,
        gross_revenue_rial: 0,
        refunded_rial: 0,
        revenue_rial: 0,
      });
    }

    const endQuarter = Math.floor((endParts.jm - 1) / 3) + 1;
    const quarterEntries: BucketEntry[] = [];
    for (let offset = safeQuarters - 1; offset >= 0; offset--) {
      let q = endQuarter - offset;
      let y = endParts.jy;
      while (q <= 0) {
        q += 4;
        y -= 1;
      }
      const season = JALALI_SEASONS[q - 1];
      quarterEntries.push({
        key: `${y}-Q${q}`,
        label: `${season.name} ${y} (فصل ${q})`,
        short_label: `${season.name} ${y}`,
        period_months_label: season.monthsLabel,
        jy: y,
        startMonth: (q - 1) * 3 + 1,
        orders_count: 0,
        paid_orders_count: 0,
        gross_revenue_rial: 0,
        refunded_rial: 0,
        revenue_rial: 0,
      });
    }

    const monthMap = new Map(monthEntries.map((e) => [e.key, e]));
    const quarterMap = new Map(quarterEntries.map((e) => [e.key, e]));

    const earliestMonthMs = jalaliStartOfDayUtcMs(monthEntries[0].jy, monthEntries[0].startMonth, 1);
    const earliestQuarterMs = jalaliStartOfDayUtcMs(quarterEntries[0].jy, quarterEntries[0].startMonth, 1);
    const sinceIso = new Date(Math.min(earliestMonthMs, earliestQuarterMs)).toISOString();

    const orders = this.db.all<{ status: string; total_rial: number; refunded_rial: number; created_at: string }>(
      `SELECT status, total_rial, refunded_rial, created_at
       FROM orders
       WHERE created_at >= ? AND created_at <= ?
       ORDER BY created_at ASC`,
      sinceIso,
      endIso,
    );

    const accumulate = (bucket: BucketEntry | undefined, o: { status: string; total_rial: number; refunded_rial: number }) => {
      if (!bucket) return;
      bucket.orders_count += 1;
      if (o.status === 'processing' || o.status === 'completed' || o.status === 'refunded') {
        const gross = Math.max(0, Number(o.total_rial || 0));
        const refunded = Math.min(gross, Math.max(0, Number(o.refunded_rial || 0)));
        bucket.gross_revenue_rial += gross;
        bucket.refunded_rial += refunded;
        bucket.revenue_rial += Math.max(0, gross - refunded);
        if (o.status === 'processing' || o.status === 'completed') {
          bucket.paid_orders_count += 1;
        }
      }
    };

    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'failed') continue;
      const p = toTehranDateParts(o.created_at);
      const mKey = `${p.jy}-${String(p.jm).padStart(2, '0')}`;
      const q = Math.floor((p.jm - 1) / 3) + 1;
      const qKey = `${p.jy}-Q${q}`;
      accumulate(monthMap.get(mKey), o);
      accumulate(quarterMap.get(qKey), o);
    }

    const finalize = (entries: BucketEntry[]): RevenueAnalysisRow[] => {
      const totalNet = entries.reduce((sum, e) => sum + e.revenue_rial, 0);
      return entries.map((e, idx) => {
        const prevNet = idx > 0 ? entries[idx - 1].revenue_rial : 0;
        const avgOrderValue = e.paid_orders_count > 0 ? Math.round(e.revenue_rial / e.paid_orders_count) : 0;
        const sharePercent = totalNet > 0 ? Number(((e.revenue_rial / totalNet) * 100).toFixed(1)) : 0;
        return {
          key: e.key,
          label: e.label,
          short_label: e.short_label,
          period_months_label: e.period_months_label,
          orders_count: e.orders_count,
          paid_orders_count: e.paid_orders_count,
          gross_revenue_rial: e.gross_revenue_rial,
          refunded_rial: e.refunded_rial,
          revenue_rial: e.revenue_rial,
          avg_order_value_rial: avgOrderValue,
          share_percent: sharePercent,
          growth_percent: idx === 0 ? null : calcGrowth(e.revenue_rial, prevNet),
        };
      });
    };

    return {
      monthly: finalize(monthEntries),
      quarterly: finalize(quarterEntries),
    };
  }

  getDashboardKpis(options?: {
    months?: number;
    preset?: JalaliRangePreset;
    from?: string;
    to?: string;
  }) {
    const months = options?.months ?? 6;
    const now = this.clock.now();
    const tehranNow = new Date(now.getTime() + TEHRAN_OFFSET_MS);
    const startOfTodayUtc = new Date(Date.UTC(tehranNow.getUTCFullYear(), tehranNow.getUTCMonth(), tehranNow.getUTCDate()) - TEHRAN_OFFSET_MS).toISOString();
    const startOfWeekUtc = new Date(now.getTime() - 7 * 86400 * 1000).toISOString();
    const startOfMonthUtc = new Date(now.getTime() - 30 * 86400 * 1000).toISOString();

    const paidStatuses = `'processing', 'completed'`;
    const todayRev = this.db.get<{ total: number }>(`SELECT COALESCE(SUM(total_rial - refunded_rial), 0) AS total FROM orders WHERE status IN (${paidStatuses}) AND created_at >= ?`, startOfTodayUtc)?.total ?? 0;
    const weekRev = this.db.get<{ total: number }>(`SELECT COALESCE(SUM(total_rial - refunded_rial), 0) AS total FROM orders WHERE status IN (${paidStatuses}) AND created_at >= ?`, startOfWeekUtc)?.total ?? 0;
    const monthRev = this.db.get<{ total: number }>(`SELECT COALESCE(SUM(total_rial - refunded_rial), 0) AS total FROM orders WHERE status IN (${paidStatuses}) AND created_at >= ?`, startOfMonthUtc)?.total ?? 0;

    const awaitingProcessing = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM orders WHERE status IN ('pending_payment', 'processing', 'on_hold')`)?.cnt ?? 0;
    const lowStockSimple = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM products WHERE deleted_at IS NULL AND product_type = 'simple' AND manage_stock = 1 AND stock_qty <= low_stock_threshold`)?.cnt ?? 0;
    const lowStockVar = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM product_variations v JOIN products p ON p.id = v.product_id WHERE p.deleted_at IS NULL AND v.manage_stock = 1 AND v.stock_qty <= p.low_stock_threshold`)?.cnt ?? 0;
    const newCustomers30d = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM customers WHERE created_at >= ?`, startOfMonthUtc)?.cnt ?? 0;

    let monthlySales = this.getMonthlySalesSeries(months);
    const defaultStartParts = toTehranDateParts(now.toISOString());
    let defaultStartMonth = defaultStartParts.jm - (Math.min(24, Math.max(1, Math.round(months))) - 1);
    let defaultStartYear = defaultStartParts.jy;
    while (defaultStartMonth <= 0) {
      defaultStartMonth += 12;
      defaultStartYear -= 1;
    }
    let funnelFromIso = new Date(jalaliStartOfDayUtcMs(defaultStartYear, defaultStartMonth, 1)).toISOString();
    let funnelToIso = now.toISOString();

    let periodSummary: {
      preset: JalaliRangePreset;
      label: string;
      from_iso: string;
      to_iso: string;
      net_revenue_rial: number;
      previous_revenue_rial: number;
      total_orders: number;
      paid_orders: number;
      avg_order_value_rial: number;
      unique_customers: number;
      new_customers: number;
      revenue_growth_percent: number | null;
      orders_growth_percent: number | null;
      aov_growth_percent: number | null;
      customers_growth_percent: number | null;
    } | undefined;

    if (options?.preset) {
      const period = resolveJalaliPeriod(options.preset, now, options.from, options.to);
      funnelFromIso = period.fromIso;
      funnelToIso = period.toIso;
      const curOrders = this.db.all<{
        customer_id: string;
        status: string;
        total_rial: number;
        refunded_rial: number;
        created_at: string;
      }>(
        `SELECT customer_id, status, total_rial, refunded_rial, created_at FROM orders WHERE created_at >= ? AND created_at <= ? ORDER BY created_at ASC`,
        period.fromIso,
        period.toIso,
      );
      const prevOrders = this.db.all<{
        customer_id: string;
        status: string;
        total_rial: number;
        refunded_rial: number;
      }>(
        `SELECT customer_id, status, total_rial, refunded_rial FROM orders WHERE created_at >= ? AND created_at <= ?`,
        period.prevFromIso,
        period.prevToIso,
      );
      const newCustCount = this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM customers WHERE created_at >= ? AND created_at <= ?`,
        period.fromIso,
        period.toIso,
      )?.cnt ?? 0;

      const curSum = summarizeOrderRows(curOrders);
      const prevSum = summarizeOrderRows(prevOrders);

      const buckets = buildContinuousBuckets(
        period.fromIso,
        period.toIso,
        period.autoGroupBy,
        'jalali',
        period.preset === 'this_week',
      );
      for (const o of curOrders) {
        if (o.status === 'cancelled' || o.status === 'failed') continue;
        const b = getBucketKey(o.created_at, period.autoGroupBy, 'jalali');
        const cur = buckets.get(b.key) ?? { key: b.key, label: b.label, short_label: b.short_label, orders_count: 0, revenue_rial: 0 };
        cur.orders_count += 1;
        if (o.status === 'processing' || o.status === 'completed' || o.status === 'refunded') {
          cur.revenue_rial += Math.max(0, o.total_rial - o.refunded_rial);
        }
        buckets.set(b.key, cur);
      }
      monthlySales = Array.from(buckets.values());

      periodSummary = {
        preset: period.preset,
        label: period.label,
        from_iso: period.fromIso,
        to_iso: period.toIso,
        net_revenue_rial: curSum.netRevenueRial,
        previous_revenue_rial: prevSum.netRevenueRial,
        total_orders: curSum.activeOrdersCount,
        paid_orders: curSum.paidOrdersCount,
        avg_order_value_rial: curSum.avgOrderValueRial,
        unique_customers: curSum.uniqueCustomers,
        new_customers: newCustCount,
        revenue_growth_percent: calcGrowth(curSum.netRevenueRial, prevSum.netRevenueRial),
        orders_growth_percent: calcGrowth(curSum.activeOrdersCount, prevSum.activeOrdersCount),
        aov_growth_percent: calcGrowth(curSum.avgOrderValueRial, prevSum.avgOrderValueRial),
        customers_growth_percent: calcGrowth(curSum.uniqueCustomers, prevSum.uniqueCustomers),
      };
    }

    const recentOrders = this.db.all<{
      id: string;
      order_number: string;
      status: string;
      total_rial: number;
      created_at: string;
      customer_name: string;
    }>(
      `SELECT o.id, o.order_number, o.status, o.total_rial, o.created_at, c.full_name AS customer_name
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       ORDER BY o.created_at DESC LIMIT 6`,
    );

    const pendingComments = this.db.all<{
      id: string;
      author_name: string;
      body: string;
      created_at: string;
      post_title: string;
    }>(
      `SELECT c.id, c.author_name, c.body, c.created_at, p.title AS post_title
       FROM blog_comments c
       JOIN blog_posts p ON p.id = c.post_id
       WHERE c.status = 'pending'
       ORDER BY c.created_at DESC LIMIT 5`,
    );

    const conversionFunnel = this.getConversionFunnel(funnelFromIso, funnelToIso);
    const revenueAnalysis = this.getRevenueAnalysis({
      monthsCount: Math.max(6, Math.min(12, Math.round(months))),
      quartersCount: 4,
    });

    return {
      kpis: {
        today_revenue_rial: todayRev,
        week_revenue_rial: weekRev,
        month_revenue_rial: monthRev,
        awaiting_processing_count: awaitingProcessing,
        low_stock_count: lowStockSimple + lowStockVar,
        new_customers_30d: newCustomers30d,
      },
      period_summary: periodSummary,
      monthly_sales: monthlySales,
      revenue_analysis: revenueAnalysis,
      conversion_funnel: conversionFunnel,
      recent_orders: recentOrders,
      pending_comments: pendingComments,
    };
  }

  getSalesReport(input: {
    groupBy: ReportGroupBy;
    calendar: 'jalali' | 'gregorian';
    days: number;
    preset?: JalaliRangePreset;
    from?: string;
    to?: string;
  }) {
    const now = this.clock.now();
    const resolved = input.preset
      ? resolveJalaliPeriod(input.preset, now, input.from, input.to)
      : null;

    const sinceIso = resolved
      ? resolved.fromIso
      : new Date(now.getTime() - input.days * 86400 * 1000).toISOString();
    const untilIso = resolved ? resolved.toIso : now.toISOString();
    const prevSinceIso = resolved
      ? resolved.prevFromIso
      : new Date(now.getTime() - input.days * 2 * 86400 * 1000).toISOString();
    const prevUntilIso = resolved
      ? resolved.prevToIso
      : new Date(new Date(sinceIso).getTime() - 1).toISOString();

    const effectiveGroupBy: ReportGroupBy =
      resolved?.preset === 'today' && input.groupBy === 'day' ? 'hour' : input.groupBy;

    const orders = this.db.all<{
      id: string;
      customer_id: string;
      status: string;
      total_rial: number;
      refunded_rial: number;
      created_at: string;
    }>(
      `SELECT id, customer_id, status, total_rial, refunded_rial, created_at FROM orders WHERE created_at >= ? AND created_at <= ? ORDER BY created_at ASC`,
      sinceIso,
      untilIso,
    );

    const buckets = buildContinuousBuckets(
      sinceIso,
      untilIso,
      effectiveGroupBy,
      input.calendar,
      resolved?.preset === 'this_week',
    );
    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'failed') continue;
      const b = getBucketKey(o.created_at, effectiveGroupBy, input.calendar);
      const cur = buckets.get(b.key) ?? { key: b.key, label: b.label, short_label: b.short_label, orders_count: 0, revenue_rial: 0 };
      cur.orders_count += 1;
      if (o.status === 'processing' || o.status === 'completed' || o.status === 'refunded') {
        cur.revenue_rial += Math.max(0, o.total_rial - o.refunded_rial);
      }
      buckets.set(b.key, cur);
    }

    const statusCounts = this.db.all<{ status: string; count: number }>(
      'SELECT status, COUNT(*) AS count FROM orders WHERE created_at >= ? AND created_at <= ? GROUP BY status',
      sinceIso,
      untilIso,
    );

    const totalProductRevenueRow = this.db.get<{ total_rev: number }>(
      `SELECT COALESCE(SUM(oi.line_total_rial), 0) AS total_rev
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status IN ('processing', 'completed') AND o.created_at >= ? AND o.created_at <= ?`,
      sinceIso,
      untilIso,
    );
    const totalProductRevenue = totalProductRevenueRow?.total_rev ?? 0;

    const topProductsRaw = this.db.all<{
      product_id: string;
      product_name: string;
      sku: string;
      category_name: string;
      qty_sold: number;
      orders_count: number;
      unique_customers: number;
      revenue_rial: number;
    }>(
      `SELECT oi.product_id,
              oi.product_name,
              COALESCE(p.sku, MAX(oi.sku), '') AS sku,
              COALESCE(
                (SELECT pc.name
                 FROM product_category_links pcl
                 JOIN product_categories pc ON pc.id = pcl.category_id
                 WHERE pcl.product_id = oi.product_id
                 ORDER BY pc.sort_order ASC, pc.name ASC
                 LIMIT 1),
                ''
              ) AS category_name,
              SUM(oi.qty) AS qty_sold,
              COUNT(DISTINCT o.id) AS orders_count,
              COUNT(DISTINCT o.customer_id) AS unique_customers,
              SUM(oi.line_total_rial) AS revenue_rial
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
       WHERE o.status IN ('processing', 'completed') AND o.created_at >= ? AND o.created_at <= ?
       GROUP BY oi.product_id, oi.product_name
       ORDER BY revenue_rial DESC, qty_sold DESC
       LIMIT 20`,
      sinceIso,
      untilIso,
    );

    const topProducts = topProductsRaw.map((p) => ({
      product_id: p.product_id,
      product_name: p.product_name,
      sku: p.sku,
      category_name: p.category_name,
      qty_sold: p.qty_sold,
      orders_count: p.orders_count,
      unique_customers: p.unique_customers,
      revenue_rial: p.revenue_rial,
      avg_unit_price_rial: p.qty_sold > 0 ? Math.round(p.revenue_rial / p.qty_sold) : 0,
      revenue_share_percent:
        totalProductRevenue > 0 ? Number(((p.revenue_rial / totalProductRevenue) * 100).toFixed(1)) : 0,
    }));

    const topCustomers = this.db.all<{ id: string; full_name: string; email: string; orders_count: number; total_spent_rial: number }>(
      `SELECT c.id, c.full_name, c.email, COUNT(o.id) AS orders_count, SUM(o.total_rial - o.refunded_rial) AS total_spent_rial
       FROM customers c
       JOIN orders o ON o.customer_id = c.id
       WHERE o.status IN ('processing', 'completed') AND o.created_at >= ? AND o.created_at <= ?
       GROUP BY c.id
       ORDER BY total_spent_rial DESC LIMIT 10`,
      sinceIso,
      untilIso,
    );

    const couponUsage = this.db.all<{ code: string; discount_type: string; amount: number; usage_count: number; usage_limit: number | null }>(
      'SELECT code, discount_type, amount, usage_count, usage_limit FROM coupons ORDER BY usage_count DESC LIMIT 20',
    );

    const prevOrders = this.db.all<{
      customer_id: string;
      status: string;
      total_rial: number;
      refunded_rial: number;
    }>(
      `SELECT customer_id, status, total_rial, refunded_rial FROM orders WHERE created_at >= ? AND created_at <= ?`,
      prevSinceIso,
      prevUntilIso,
    );

    const currentSummary = summarizeOrderRows(orders);
    const prevSummary = summarizeOrderRows(prevOrders);
    const conversionFunnel = this.getConversionFunnel(sinceIso, untilIso);
    const revenueAnalysis = this.getRevenueAnalysis({
      monthsCount: 12,
      quartersCount: 4,
      untilIso,
    });

    return {
      period: resolved
        ? {
            preset: resolved.preset,
            label: resolved.label,
            from_iso: resolved.fromIso,
            to_iso: resolved.toIso,
            group_by: effectiveGroupBy,
          }
        : undefined,
      summary: {
        net_revenue_rial: currentSummary.netRevenueRial,
        previous_revenue_rial: prevSummary.netRevenueRial,
        total_orders: currentSummary.activeOrdersCount,
        paid_orders: currentSummary.paidOrdersCount,
        previous_orders: prevSummary.activeOrdersCount,
        avg_order_value_rial: currentSummary.avgOrderValueRial,
        previous_avg_order_value_rial: prevSummary.avgOrderValueRial,
        unique_customers: currentSummary.uniqueCustomers,
        previous_unique_customers: prevSummary.uniqueCustomers,
        revenue_growth_percent: calcGrowth(currentSummary.netRevenueRial, prevSummary.netRevenueRial),
        orders_growth_percent: calcGrowth(currentSummary.activeOrdersCount, prevSummary.activeOrdersCount),
        aov_growth_percent: calcGrowth(currentSummary.avgOrderValueRial, prevSummary.avgOrderValueRial),
        customers_growth_percent: calcGrowth(currentSummary.uniqueCustomers, prevSummary.uniqueCustomers),
      },
      timeseries: Array.from(buckets.values()),
      revenue_analysis: revenueAnalysis,
      conversion_funnel: conversionFunnel,
      status_counts: statusCounts,
      top_products: topProducts,
      top_customers: topCustomers,
      coupon_usage: couponUsage,
    };
  }

  exportOrdersCsv(): string {
    const rows = this.db.all<{
      order_number: string;
      customer_name: string;
      customer_email: string;
      status: string;
      subtotal_rial: number;
      discount_rial: number;
      shipping_rial: number;
      tax_rial: number;
      total_rial: number;
      refunded_rial: number;
      created_at: string;
    }>(
      `SELECT o.order_number, c.full_name AS customer_name, c.email AS customer_email, o.status,
              o.subtotal_rial, o.discount_rial, o.shipping_rial, o.tax_rial, o.total_rial, o.refunded_rial, o.created_at
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       ORDER BY o.created_at DESC`,
    );

    const header = ['شماره سفارش', 'مشتری', 'ایمیل', 'وضعیت', 'جمع کل (ریال)', 'تخفیف (ریال)', 'ارسال (ریال)', 'مالیات (ریال)', 'مبلغ نهایی (ریال)', 'بازپرداخت (ریال)', 'تاریخ ثبت (UTC)'];
    return buildCsvDocument(
      header,
      rows.map((r) => [
        r.order_number, r.customer_name, r.customer_email, r.status,
        r.subtotal_rial, r.discount_rial, r.shipping_rial, r.tax_rial, r.total_rial, r.refunded_rial, r.created_at,
      ]),
    );
  }
}

function parsePresetParam(raw: unknown): JalaliRangePreset | undefined {
  if (raw === 'today' || raw === 'this_week' || raw === 'this_month' || raw === 'this_year' || raw === 'custom') {
    return raw;
  }
  return undefined;
}

function parseFunnelRangeParam(raw: unknown): FunnelRangePreset {
  if (raw === 'today' || raw === 'this_month' || raw === 'last_3_months') {
    return raw;
  }
  return 'this_month';
}

export class ReportsHandler {
  private readonly service: ReportsService;
  private readonly funnel?: FunnelTracker;

  constructor(service: ReportsService, funnel?: FunnelTracker) {
    this.service = service;
    this.funnel = funnel;
  }

  dashboard = (req: Request, res: Response): void => {
    const rawMonths = Number(req.query.months || 6);
    const months = Number.isFinite(rawMonths) ? Math.min(12, Math.max(3, Math.round(rawMonths))) : 6;
    const preset = parsePresetParam(req.query.preset);
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    res.json({ data: this.service.getDashboardKpis({ months, preset, from, to }) });
  };

  dashboardFunnel = (req: Request, res: Response): void => {
    const range = parseFunnelRangeParam(req.query.range);
    res.json({ data: this.service.getConversionFunnelByRange(range) });
  };

  sales = (req: Request, res: Response): void => {
    const rawGroup = req.query.group_by;
    const groupBy: ReportGroupBy =
      rawGroup === 'quarter' || rawGroup === 'month' || rawGroup === 'week' || rawGroup === 'hour' ? rawGroup : 'day';
    const calendar = req.query.calendar === 'gregorian' ? 'gregorian' : 'jalali';
    const days = Math.min(365, Math.max(1, Number(req.query.days || 30)));
    const preset = parsePresetParam(req.query.preset);
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    res.json({ data: this.service.getSalesReport({ groupBy, calendar, days, preset, from, to }) });
  };

  salesFunnel = (req: Request, res: Response): void => {
    const range = parseFunnelRangeParam(req.query.range);
    res.json({ data: this.service.getConversionFunnelByRange(range) });
  };

  exportCsv = (_req: Request, res: Response): void => {
    const csv = this.service.exportOrdersCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="orders-report.csv"');
    res.send(csv);
  };

  recordPublicFunnelEvent = (req: Request, res: Response): void => {
    if (!this.funnel) {
      res.status(204).end();
      return;
    }
    const stageRaw = String(req.body?.stage || '');
    if (stageRaw !== 'product_view' && stageRaw !== 'checkout_started') {
      throw Errors.validation('مرحله رویداد قیف تبدیل نامعتبر است.');
    }
    const productId = typeof req.body?.product_id === 'string' && req.body.product_id ? req.body.product_id : null;
    const sessionKey =
      req.customerAuth?.customerId ||
      (typeof req.body?.session_key === 'string' && req.body.session_key) ||
      req.header('X-Cart-Token') ||
      req.ip ||
      req.requestId ||
      'guest';

    this.funnel.record({
      stage: stageRaw,
      sessionKey,
      customerId: req.customerAuth?.customerId ?? null,
      productId,
    });
    res.status(201).json({ data: { recorded: true, stage: stageRaw } });
  };
}

export function createReportsAdminRouter(handler: ReportsHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/dashboard', requirePerm('dashboard.view'), asyncHandler(handler.dashboard));
  router.get('/dashboard/funnel', requirePerm('dashboard.view'), asyncHandler(handler.dashboardFunnel));
  router.get('/sales', requirePerm('reports.view'), asyncHandler(handler.sales));
  router.get('/sales/funnel', requirePerm('reports.view'), asyncHandler(handler.salesFunnel));
  router.get('/export.csv', requirePerm('reports.view'), asyncHandler(handler.exportCsv));
  return router;
}
