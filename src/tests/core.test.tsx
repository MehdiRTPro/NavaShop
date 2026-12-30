import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { displayAmountToRial, formatMoneyInWordsRial, formatMoneyRial, rialToDisplayAmount, toPersianDigits } from '../lib/money';
import { formatJalaliDate, getJalaliMonthGrid, jalaliPartsToUtcIso } from '../lib/jalali';
import * as pdfModule from '../lib/pdf';
import { ForbiddenPage } from '../features/auth/ErrorPages';
import { ThemeProvider, ThemeToggleButton } from '../app/theme-context';
import * as authContext from '../app/auth-context';
import * as apiModule from '../lib/api';
import { ToastProvider } from '../components/ui/toast';
import { FullScreenLoader, PageLoadingState, TopFetchProgressBar } from '../components/ui/loading';
import { Textarea } from '../components/ui/primitives';
import { AudioWaveformCanvas } from '../components/voice/AudioWaveformCanvas';
import * as tinyAsrEngineModule from '../lib/tinyasr/engine';
import * as tinyAsrAudioModule from '../lib/tinyasr/audio-capture';
import { isGzipBuffer } from '../lib/tinyasr/cache';
import {
  applyTinyAsrEvents,
  buildTranscriptSnapshot,
  computeWaveformBars,
  createEmptyTranscriptState,
  formatRecordingDuration,
  insertTranscriptText,
} from '../lib/tinyasr/transcript';
import type { TinyAsrEngineSnapshot } from '../lib/tinyasr/types';
import { ProductsPage } from '../features/products/ProductsPage';
import { CouponsPage } from '../features/coupons/CouponsPage';
import { SetupPage } from '../features/setup/SetupPage';
import { OrderInvoiceSheet } from '../features/orders/OrderInvoiceSheet';
import { OrderDetailPage } from '../features/orders/OrderDetailPage';
import { OrderStatusTimeline } from '../features/orders/OrderStatusTimeline';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { OrdersPage } from '../features/orders/OrdersPage';
import { ArticlePreviewModal } from '../features/blog/ArticlePreviewModal';
import { BlogTaxonomiesPage } from '../features/blog/BlogTaxonomiesPage';
import { CategoriesPage } from '../features/categories/CategoriesPage';
import { InventoryPage } from '../features/inventory/InventoryPage';
import { AuditPage } from '../features/audit/AuditPage';
import { LiveNotificationsProvider, NotificationHeaderControls } from '../components/ui/LiveNotifications';
import {
  isSoundAlertsEnabled,
  playNotificationChime,
  resetNotificationAudioForTests,
  setSoundAlertsEnabled,
} from '../lib/notification-sound';
import type { OrderDetail } from '../features/orders/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Money Formatting & Integer Rial Math', () => {
  it('converts integer Rials to Toman (÷10) cleanly and formats Persian digits', () => {
    expect(rialToDisplayAmount(15_500_000, 'toman')).toBe(1_550_000);
    expect(rialToDisplayAmount(15_500_000, 'rial')).toBe(15_500_000);
    expect(formatMoneyRial(2_500_000, 'toman', true)).toBe(`${toPersianDigits('250,000')} تومان`);
    expect(formatMoneyRial(2_500_000, 'rial', false)).toBe('2,500,000 ریال');
  });

  it('converts display input back to integer Rials accurately', () => {
    expect(displayAmountToRial('۲۵۰,۰۰۰', 'toman')).toBe(2_500_000);
    expect(displayAmountToRial('250000', 'rial')).toBe(250_000);
  });
});

describe('Jalali Calendar & Tehran Timezone', () => {
  it('converts Jalali dates to UTC ISO and back accurately including leap day 1403/12/30', () => {
    const leapIso = jalaliPartsToUtcIso(1403, 12, 30, 12, 0);
    expect(formatJalaliDate(leapIso, false)).toBe('1403/12/30');
    expect(() => jalaliPartsToUtcIso(1402, 12, 30, 12, 0)).toThrow();
  });

  it('computes Jalali month length correctly for leap and non-leap Esfand', () => {
    expect(getJalaliMonthGrid(1403, 12).daysInMonth).toBe(30);
    expect(getJalaliMonthGrid(1402, 12).daysInMonth).toBe(29);
  });
});

describe('Permission-Denied UI', () => {
  it('renders Persian 403 ForbiddenPage cleanly', () => {
    render(
      <MemoryRouter>
        <ForbiddenPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('۴۰۳')).toBeTruthy();
    expect(screen.getByText('دسترسی غیرمجاز')).toBeTruthy();
  });
});

describe('ThemeProvider & Dark Mode Persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
  });

  it('toggles dark class, colorScheme, and persists choice to localStorage via compact toggle', () => {
    render(
      <ThemeProvider>
        <ThemeToggleButton compact />
      </ThemeProvider>,
    );

    const toggleBtn = screen.getByRole('button', { name: 'تغییر به حالت تاریک' });
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fireEvent.click(toggleBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(window.localStorage.getItem('novashop_theme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'تغییر به حالت روشن' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(window.localStorage.getItem('novashop_theme')).toBe('light');
  });

  it('supports 3-way Light / Dark / System theme selection in Persian UI', () => {
    window.localStorage.setItem('novashop_theme', 'dark');

    render(
      <ThemeProvider>
        <ThemeToggleButton />
      </ThemeProvider>,
    );

    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'روشن' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem('novashop_theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: 'تاریک' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('novashop_theme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'خودکار' }));
    expect(window.localStorage.getItem('novashop_theme')).toBe('system');
  });
});

describe('ProductsPage Bulk Selection & Quick-Update', () => {
  it('selects multiple products, reveals contextual toolbar, and submits bulk price + stock update', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر تست',
        email: 'admin@test.ir',
        roles: ['owner'],
        permissions: ['products.view', 'products.create', 'products.update', 'products.delete'],
      },
      settings: {
        store_name: 'نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });

    const bulkCalls: Array<{ url: string; method?: string; body?: unknown }> = [];

    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, opts) => {
      if (url === '/api/v1/admin/categories') {
        return { data: [{ id: 'cat_1', name: 'الکترونیک' }] } as never;
      }
      if (url.startsWith('/api/v1/admin/products?')) {
        return {
          data: [
            {
              id: 'prd_1',
              product_type: 'simple',
              name: 'هدفون بی‌سیم نوا',
              slug: 'headphone-nova',
              sku: 'HD-01',
              status: 'published',
              regular_price_rial: 10_000_000,
              effective_price_rial: 10_000_000,
              is_on_sale: false,
              featured_url: null,
              manage_stock: 1,
              stock_qty: 8,
              low_stock_threshold: 3,
              categories: [{ id: 'cat_1', name: 'الکترونیک' }],
              variations: [],
            },
            {
              id: 'prd_2',
              product_type: 'simple',
              name: 'کیبورد مکانیکی پرو',
              slug: 'keyboard-pro',
              sku: 'KB-02',
              status: 'published',
              regular_price_rial: 20_000_000,
              effective_price_rial: 20_000_000,
              is_on_sale: false,
              featured_url: null,
              manage_stock: 1,
              stock_qty: 0,
              low_stock_threshold: 3,
              categories: [{ id: 'cat_1', name: 'الکترونیک' }],
              variations: [],
            },
          ],
          meta: { page: 1, limit: 15, total: 2, total_pages: 1 },
          links: { self: url, next: null, prev: null },
        } as never;
      }
      if (url === '/api/v1/admin/products/bulk') {
        bulkCalls.push({ url, method: opts?.method, body: opts?.body ? JSON.parse(String(opts.body)) : undefined });
        return { data: { updated_count: 2, updated_ids: ['prd_1', 'prd_2'] } } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ToastProvider>
            <ProductsPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const row1Checkbox = await screen.findByLabelText('انتخاب هدفون بی‌سیم نوا');
    const row2Checkbox = screen.getByLabelText('انتخاب کیبورد مکانیکی پرو');

    fireEvent.click(row1Checkbox);
    fireEvent.click(row2Checkbox);

    expect(screen.getByText('۲ محصول انتخاب شده')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'ویرایش سریع هردو' }));
    expect(screen.getByText('به‌روزرسانی گروهی (۲ محصول)')).toBeTruthy();

    // Select +20% preset and change stock mode to out_of_stock
    fireEvent.click(screen.getByRole('button', { name: '+۲۰٪' }));
    const stockSelect = screen.getByDisplayValue('تنظیم تعداد موجودی مشخص');
    fireEvent.change(stockSelect, { target: { value: 'out_of_stock' } });

    fireEvent.click(screen.getByRole('button', { name: 'اعمال روی ۲ محصول' }));

    await waitFor(() => {
      expect(bulkCalls.length).toBe(1);
    });

    expect(bulkCalls[0]).toEqual({
      url: '/api/v1/admin/products/bulk',
      method: 'PATCH',
      body: {
        product_ids: ['prd_1', 'prd_2'],
        price_update: {
          mode: 'percent_adjust',
          percent: 20,
          sale_mode: 'keep',
          apply_to_variations: true,
        },
        stock_update: {
          mode: 'out_of_stock',
        },
      },
    });

    await waitFor(() => {
      expect(screen.queryByText('۲ محصول انتخاب شده')).toBeNull();
    });
  });
});

describe('Order Invoice Print & PDF Export', () => {
  const sampleOrder: OrderDetail = {
    id: 'ord_1',
    order_number: 'NV-1404-1001',
    customer_id: 'cust_1',
    status: 'processing',
    subtotal_rial: 15_000_000,
    discount_rial: 1_500_000,
    shipping_rial: 500_000,
    tax_rial: 1_215_000,
    total_rial: 15_215_000,
    refunded_rial: 0,
    coupon_code: 'NOWRUZ10',
    shipping_method_title: 'پست پیشتاز',
    shipping_address: {
      recipient_name: 'سارا محمدی',
      province: 'تهران',
      city: 'تهران',
      address_line: 'خیابان ولیعصر، کوچه بهار، پلاک ۱۲',
      postal_code: '1415564311',
      phone: '09121234567',
    },
    customer_note: 'لطفاً پیش از ارسال تماس بگیرید.',
    internal_note: 'یادداشت محرمانه داخلی',
    paid_at: '2026-04-10T10:30:00.000Z',
    created_at: '2026-04-10T10:00:00.000Z',
    customer: {
      id: 'cust_1',
      full_name: 'سارا محمدی',
      email: 'sara@example.ir',
      phone: '09121234567',
    },
    items: [
      {
        id: 'itm_1',
        product_name: 'ساعت هوشمند نوا واچ',
        sku: 'NV-WTC-01',
        attributes: { رنگ: 'مشکی', سایز: '۴۴ میلی‌متر' },
        qty: 1,
        unit_price_rial: 15_000_000,
        tax_amount_rial: 1_215_000,
        line_total_rial: 15_000_000,
      },
    ],
    events: [
      {
        id: 'ev_1',
        event_type: 'status_changed',
        from_status: 'pending_payment',
        to_status: 'processing',
        note: 'پرداخت تایید شد',
        created_at: '2026-04-10T10:30:00.000Z',
      },
    ],
    payments: [
      {
        id: 'pay_1',
        provider: 'manual',
        status: 'paid',
        amount_rial: 15_215_000,
        refunded_rial: 0,
        reference_code: 'TRK-88412',
        created_at: '2026-04-10T10:30:00.000Z',
      },
    ],
  };

  function mockAuthAndOrderApi() {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر فروشگاه',
        email: 'admin@novashop.ir',
        roles: ['owner'],
        permissions: ['orders.view', 'orders.update', 'payments.manage', 'orders.refund'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });

    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      if (url === '/api/v1/admin/orders/ord_1') {
        return { data: sampleOrder } as never;
      }
      if (url.startsWith('/api/v1/admin/orders?')) {
        return {
          data: [
            {
              id: 'ord_1',
              order_number: 'NV-1404-1001',
              customer_name: 'سارا محمدی',
              customer_email: 'sara@example.ir',
              status: 'processing',
              total_rial: 15_215_000,
              items_count: 1,
              created_at: '2026-04-10T10:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 15, total: 1, total_pages: 1 },
          links: { self: url, next: null, prev: null },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });
  }

  it('calculates single and multi-page A4 PDF slices accurately', () => {
    expect(pdfModule.calculateA4PageSlices(0, 1000)).toEqual([]);

    const single = pdfModule.calculateA4PageSlices(1588, 1200);
    expect(single.length).toBe(1);
    expect(single[0].offsetYPx).toBe(0);
    expect(single[0].sliceHeightPx).toBe(1200);
    expect(single[0].renderedWidthMm).toBe(190);

    const multi = pdfModule.calculateA4PageSlices(1588, 5000);
    expect(multi.length).toBeGreaterThan(1);
    const totalSlicedHeight = multi.reduce((acc, s) => acc + s.sliceHeightPx, 0);
    expect(totalSlicedHeight).toBe(5000);
  });

  it('renders formal Persian RTL OrderInvoiceSheet with buyer, shipping, items, and payment details', () => {
    render(
      <OrderInvoiceSheet
        order={sampleOrder}
        settings={{
          store_name: 'فروشگاه نواشاپ',
          currency_display: 'toman',
          persian_digits: true,
          prices_include_tax: true,
        }}
        printedAtIso="2026-04-10T11:00:00.000Z"
      />,
    );

    expect(screen.getByText('صورتحساب فروش کالا و خدمات')).toBeTruthy();
    expect(screen.getAllByText('NV-1404-1001').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('سارا محمدی').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('ساعت هوشمند نوا واچ')).toBeTruthy();
    expect(screen.getByText(/NV-WTC-01/)).toBeTruthy();
    expect(screen.getByText(/TRK-88412/)).toBeTruthy();
    expect(screen.getByText('لطفاً پیش از ارسال تماس بگیرید.')).toBeTruthy();
    expect(screen.getByText('مالیات ردیف')).toBeTruthy();
    expect(screen.getByText(formatMoneyInWordsRial(sampleOrder.total_rial, 'toman'))).toBeTruthy();
    expect(screen.getByText(/جمع اقلام فاکتور/)).toBeTruthy();
  });

  it('supports print, print-preview modal, and PDF export on OrderDetailPage', async () => {
    mockAuthAndOrderApi();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const pdfSpy = vi.spyOn(pdfModule, 'exportElementToPdf').mockResolvedValue(undefined);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/ord_1']}>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id" element={<OrderDetailPage />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByText('سفارش NV-1404-1001');

    fireEvent.click(screen.getByRole('button', { name: 'چاپ فاکتور' }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'پیش‌نمایش چاپ' }));
    expect(screen.getByText('پیش‌نمایش چاپ فاکتور NV-1404-1001')).toBeTruthy();
    const taxToggle = screen.getByLabelText('ستون مالیات ردیف‌ها') as HTMLInputElement;
    expect(taxToggle.checked).toBe(true);
    fireEvent.click(taxToggle);
    expect(taxToggle.checked).toBe(false);
    expect(screen.getByLabelText('کادر مهر و امضا')).toBeTruthy();
    expect(screen.getByLabelText('بارکد شماره سفارش')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'خروجی PDF' }));
    await waitFor(() => {
      expect(pdfSpy).toHaveBeenCalledTimes(1);
    });
    expect(pdfSpy.mock.calls[0][1]).toBe('invoice-NV-1404-1001.pdf');
    expect(await screen.findByText('فایل PDF فاکتور سفارش آماده و دانلود شد.')).toBeTruthy();
  });

  it('renders official proforma invoice with digital stamp & signature and rejects unsafe seal URLs', () => {
    render(
      <OrderInvoiceSheet
        order={sampleOrder}
        settings={{
          store_name: 'فروشگاه نواشاپ',
          currency_display: 'toman',
          persian_digits: true,
          prices_include_tax: true,
          store_legal_name: 'شرکت نواشاپ',
          store_economic_code: '411122223333',
          store_stamp_url: 'javascript:alert(1)',
          store_signature_url: 'data:image/svg+xml;base64,PHN2Zz4=',
        }}
        printedAtIso="2026-04-10T11:00:00.000Z"
        documentType="proforma"
        proformaMeta={{
          proforma_number: 'PF-NV-1404-1001',
          valid_until_iso: '2026-04-17T11:00:00.000Z',
          validity_days: 7,
          note: 'اعتبار قیمت ۷ روز کاری است.',
          include_stamp: true,
          include_signature: true,
        }}
      />,
    );

    expect(screen.getByText('پیش‌فاکتور رسمی فروش کالا و خدمات')).toBeTruthy();
    expect(screen.getAllByText('شرکت نواشاپ').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('411122223333')).toBeTruthy();
    expect(screen.getByText('اعتبار قیمت ۷ روز کاری است.')).toBeTruthy();
    expect(screen.getByLabelText('مهر دیجیتال فروشگاه')).toBeTruthy();
    expect(screen.getByLabelText('امضای دیجیتال مجاز')).toBeTruthy();
    // Unsafe stamp/signature URLs must never render as <img>
    expect(screen.queryByRole('img', { name: 'مهر دیجیتال فروشگاه' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'امضای دیجیتال فروشگاه' })).toBeNull();
  });

  it('opens official proforma modal from OrderDetailPage and submits proforma issuance', async () => {
    mockAuthAndOrderApi();
    const fetchSpy = vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (url === '/api/v1/admin/orders/ord_1') {
        return { data: sampleOrder } as never;
      }
      if (url === '/api/v1/admin/orders/ord_1/proforma/send' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        expect(body.recipient_email).toBe('sara@example.ir');
        expect(body.include_stamp).toBe(true);
        expect(body.include_signature).toBe(true);
        return {
          data: {
            proforma: {
              proforma_number: 'PF-NV-1404-1001',
              recipient_email: 'sara@example.ir',
              validity_days: 7,
              issued_at: '2026-04-10T11:00:00.000Z',
              valid_until: '2026-04-17T11:00:00.000Z',
              include_stamp: true,
              include_signature: true,
              note: '',
              delivery_mode: 'logged_ready_to_share',
              smtp_configured: false,
            },
            order: sampleOrder,
          },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/ord_1']}>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id" element={<OrderDetailPage />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByText('سفارش NV-1404-1001');
    fireEvent.click(screen.getByRole('button', { name: 'صدور و ارسال پیش‌فاکتور' }));

    expect(await screen.findByText('صدور و ارسال پیش‌فاکتور رسمی سفارش NV-1404-1001')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'صدور و ارسال به مشتری' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/admin/orders/ord_1/proforma/send',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    expect(await screen.findByText(/پیش‌فاکتور رسمی PF-NV-1404-1001/)).toBeTruthy();
  });

  it('renders OrderStatusTimeline stepper, filters events by category, toggles sort order, and shows exceptional banners', () => {
    const timelineOrder = {
      ...sampleOrder,
      events: [
        {
          id: 'ev_1',
          event_type: 'order_created',
          from_status: null,
          to_status: 'pending_payment',
          note: 'سفارش ثبت شد.',
          actor_type: 'customer',
          created_at: '2026-04-10T10:00:00.000Z',
        },
        {
          id: 'ev_2',
          event_type: 'manual_payment_confirmed',
          from_status: 'pending_payment',
          to_status: 'processing',
          note: 'تایید پرداخت با کد TRK-88412',
          actor_type: 'staff',
          created_at: '2026-04-10T10:30:00.000Z',
        },
        {
          id: 'ev_3',
          event_type: 'proforma_sent',
          from_status: 'processing',
          to_status: 'processing',
          note: 'پیش‌فاکتور رسمی PF-NV-1404-1001 صادر شد.',
          actor_type: 'staff',
          created_at: '2026-04-10T11:00:00.000Z',
        },
      ],
    };

    const { rerender } = render(<OrderStatusTimeline order={timelineOrder} persianDigits={true} />);

    expect(screen.getByText('تایم‌لاین وضعیت و تاریخچه سفارش')).toBeTruthy();
    expect(screen.getByLabelText('مراحل پیشرفت سفارش')).toBeTruthy();
    expect(screen.getByText('تحویل و تکمیل')).toBeTruthy();

    // Newest-first by default: proforma event renders before order_created
    const headingsDesc = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headingsDesc[0]).toBe('صدور پیش‌فاکتور رسمی');
    expect(headingsDesc[2]).toBe('ثبت سفارش');

    // Toggle sort order to oldest-first
    fireEvent.click(screen.getByRole('button', { name: 'نمایش بر اساس قدیمی‌ترین' }));
    const headingsAsc = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headingsAsc[0]).toBe('ثبت سفارش');
    expect(headingsAsc[2]).toBe('صدور پیش‌فاکتور رسمی');

    // Filter to payment events only
    fireEvent.click(screen.getByRole('button', { name: 'پرداخت' }));
    expect(screen.getByText('تایید پرداخت دستی')).toBeTruthy();
    expect(screen.queryByText('صدور پیش‌فاکتور رسمی')).toBeNull();

    // Cancelled notice lives solely in OrderDetailPage's top banner (no duplicate in timeline)
    rerender(<OrderStatusTimeline order={{ ...timelineOrder, status: 'cancelled' }} persianDigits={true} />);
    expect(screen.queryByText('این سفارش لغو شده است.')).toBeNull();

    // Refunded order still shows its exceptional callout banner inside timeline
    rerender(<OrderStatusTimeline order={{ ...timelineOrder, status: 'refunded' }} persianDigits={true} />);
    expect(screen.getByText('مبلغ این سفارش بازپرداخت شده است.')).toBeTruthy();
  });

  it('opens ReturnRequestModal from OrderDetailPage, submits return request, and renders return management card', async () => {
    mockAuthAndOrderApi();
    const orderWithReturn: OrderDetail = {
      ...sampleOrder,
      returns: [
        {
          id: 'ret_1',
          return_number: 'RET-NV-1404-1001-1234',
          order_id: 'ord_1',
          status: 'requested',
          reason: 'کالای معیوب یا آسیب‌دیده',
          resolution: 'refund',
          restock_items: 1,
          refund_amount_rial: 15_215_000,
          refund_method: 'bank_transfer',
          refund_reference: '',
          staff_note: '',
          created_at: '2026-04-11T10:00:00.000Z',
          updated_at: '2026-04-11T10:00:00.000Z',
          refunded_at: null,
          items: [
            {
              id: 'reti_1',
              return_id: 'ret_1',
              order_item_id: 'itm_1',
              product_id: 'prd_1',
              variation_id: null,
              product_name: 'ساعت هوشمند نوا واچ',
              sku: 'NV-WTC-01',
              qty: 1,
              unit_price_rial: 15_000_000,
              line_refund_rial: 15_215_000,
            },
          ],
        },
      ],
      events: [
        ...sampleOrder.events,
        {
          id: 'ev_ret_1',
          event_type: 'return_requested',
          from_status: 'processing',
          to_status: 'processing',
          note: 'ثبت درخواست مرجوعی RET-NV-1404-1001-1234',
          actor_type: 'staff',
          created_at: '2026-04-11T10:00:00.000Z',
        },
      ],
    };

    let created = false;
    const fetchSpy = vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (url === '/api/v1/admin/orders/ord_1') {
        return { data: created ? orderWithReturn : sampleOrder } as never;
      }
      if (url === '/api/v1/admin/orders/ord_1/returns' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        expect(body.items).toEqual([{ order_item_id: 'itm_1', qty: 1 }]);
        expect(body.reason).toBe('کالای معیوب یا آسیب‌دیده');
        expect(body.restock_items).toBe(true);
        created = true;
        return {
          data: {
            return_request: orderWithReturn.returns![0],
            order: orderWithReturn,
          },
        } as never;
      }
      if (url === '/api/v1/admin/orders/ord_1/returns/ret_1' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body || '{}'));
        expect(body.status).toBe('approved');
        return {
          data: {
            return_request: { ...orderWithReturn.returns![0], status: 'approved' },
            order: {
              ...orderWithReturn,
              returns: [{ ...orderWithReturn.returns![0], status: 'approved' }],
            },
          },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/ord_1']}>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id" element={<OrderDetailPage />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByText('سفارش NV-1404-1001');
    fireEvent.click(screen.getByRole('button', { name: 'درخواست مرجوعی و استرداد' }));

    expect(await screen.findByText('ثبت درخواست مرجوعی و استرداد — سفارش NV-1404-1001')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('انتخاب ساعت هوشمند نوا واچ'));
    fireEvent.click(screen.getByRole('button', { name: 'کالای معیوب یا آسیب‌دیده' }));
    fireEvent.click(screen.getByRole('button', { name: 'ثبت درخواست مرجوعی' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/admin/orders/ord_1/returns',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Card renders after refetch with approve button
    expect(await screen.findByText('درخواست‌های مرجوعی و استرداد')).toBeTruthy();
    expect(screen.getByText('RET-NV-1404-1001-1234')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'تایید مرجوعی' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/admin/orders/ord_1/returns/ret_1',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    // Timeline filter tab for returns displays return_requested event
    fireEvent.click(screen.getByRole('button', { name: 'مرجوعی' }));
    expect(screen.getByText('ثبت درخواست مرجوعی کالا')).toBeTruthy();
  });

  it('opens GiftCardModal from OrderDetailPage, selects theme & preset message, issues gift card, prints, and deletes it', async () => {
    mockAuthAndOrderApi();
    const savedCard = {
      id: 'gc_1',
      card_code: 'GC-NV-1404-1001-4321',
      order_id: 'ord_1',
      recipient_name: 'سارا محمدی',
      sender_name: 'سارا محمدی',
      message: 'تولدت مبارک! برایت سالی سرشار از سلامتی، لبخند و لحظه‌های به‌یادماندنی آرزو می‌کنم.',
      theme: 'gold' as const,
      amount_rial: null,
      show_order_number: 1,
      show_amount: 0,
      created_at: '2026-04-11T10:00:00.000Z',
      updated_at: '2026-04-11T10:00:00.000Z',
    };

    let hasCard = false;
    const fetchSpy = vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (url === '/api/v1/admin/orders/ord_1') {
        return { data: hasCard ? { ...sampleOrder, gift_cards: [savedCard] } : sampleOrder } as never;
      }
      if (url === '/api/v1/admin/orders/ord_1/gift-cards' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        expect(body.theme).toBe('gold');
        expect(body.recipient_name).toBe('سارا محمدی');
        hasCard = true;
        return {
          data: {
            gift_card: savedCard,
            order: { ...sampleOrder, gift_cards: [savedCard] },
          },
        } as never;
      }
      if (url === '/api/v1/admin/orders/ord_1/gift-cards/gc_1' && init?.method === 'DELETE') {
        hasCard = false;
        return { data: sampleOrder } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const origPrint = window.print;
    const printSpy = vi.fn();
    window.print = printSpy;
    const origRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    }) as typeof window.requestAnimationFrame;

    try {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/orders/ord_1']}>
            <ToastProvider>
              <Routes>
                <Route path="/orders/:id" element={<OrderDetailPage />} />
              </Routes>
            </ToastProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await screen.findByText('سفارش NV-1404-1001');
      fireEvent.click(screen.getByRole('button', { name: 'کارت هدیه و یادداشت' }));

      expect(await screen.findByText('صدور و چاپ کارت هدیه — سفارش NV-1404-1001')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'طلایی تشریفاتی' }));
      fireEvent.click(screen.getByRole('button', { name: 'تولد' }));
      fireEvent.click(screen.getByRole('button', { name: 'ذخیره و صدور کارت هدیه' }));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/v1/admin/orders/ord_1/gift-cards',
          expect.objectContaining({ method: 'POST' }),
        );
      });

      fireEvent.click(screen.getByRole('button', { name: 'چاپ کارت هدیه' }));
      expect(printSpy).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getAllByRole('button', { name: 'بستن' })[0]);
      expect(await screen.findByText('کارت‌های هدیه و یادداشت‌های مشتری')).toBeTruthy();
      expect(screen.getByText('GC-NV-1404-1001-4321')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'حذف کارت هدیه GC-NV-1404-1001-4321' }));
      fireEvent.click(await screen.findByRole('button', { name: 'تایید حذف' }));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/v1/admin/orders/ord_1/gift-cards/gc_1',
          expect.objectContaining({ method: 'DELETE' }),
        );
      });
    } finally {
      window.print = origPrint;
      window.requestAnimationFrame = origRaf;
    }
  });

  it('supports quick print preview and direct PDF export from OrdersPage table rows', async () => {
    mockAuthAndOrderApi();
    const pdfSpy = vi.spyOn(pdfModule, 'exportElementToPdf').mockResolvedValue(undefined);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ToastProvider>
            <OrdersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const quickPrintBtn = await screen.findByRole('button', { name: 'چاپ فاکتور NV-1404-1001' });
    fireEvent.click(quickPrintBtn);

    expect(await screen.findByText('پیش‌نمایش چاپ فاکتور NV-1404-1001')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'بستن' }));

    const quickPdfBtn = screen.getByRole('button', { name: 'خروجی PDF NV-1404-1001' });
    fireEvent.click(quickPdfBtn);

    await waitFor(() => {
      expect(pdfSpy).toHaveBeenCalledTimes(1);
    });
    expect(pdfSpy.mock.calls[0][1]).toBe('invoice-NV-1404-1001.pdf');
  });

  it('selects multiple orders on OrdersPage, opens BulkProformaModal, sends bulk proformas, and prints multiple sheets', async () => {
    mockAuthAndOrderApi();
    const secondOrder: OrderDetail = {
      ...sampleOrder,
      id: 'ord_2',
      order_number: 'NV-1404-1002',
      total_rial: 8_500_000,
      customer: { id: 'cust_2', full_name: 'علی رضایی', email: 'ali@example.ir', phone: '09129876543' },
    };

    const fetchSpy = vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (String(url).startsWith('/api/v1/admin/orders?')) {
        return {
          data: [
            {
              id: 'ord_1',
              order_number: 'NV-1404-1001',
              customer_name: 'سارا محمدی',
              customer_email: 'sara@example.ir',
              status: 'processing',
              total_rial: 15_215_000,
              items_count: 1,
              created_at: '2026-04-10T10:00:00.000Z',
            },
            {
              id: 'ord_2',
              order_number: 'NV-1404-1002',
              customer_name: 'علی رضایی',
              customer_email: 'ali@example.ir',
              status: 'completed',
              total_rial: 8_500_000,
              items_count: 2,
              created_at: '2026-04-11T10:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 15, total: 2, total_pages: 1 },
        } as never;
      }
      if (url === '/api/v1/admin/orders/proforma/bulk-details' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        expect(body.order_ids).toEqual(['ord_1', 'ord_2']);
        return { data: [sampleOrder, secondOrder] } as never;
      }
      if (url === '/api/v1/admin/orders/proforma/bulk-send' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        expect(body.order_ids).toEqual(['ord_1', 'ord_2']);
        expect(body.include_stamp).toBe(true);
        expect(body.include_signature).toBe(true);
        return {
          data: {
            issued_count: 2,
            failed_count: 0,
            smtp_configured: false,
            delivery_mode: 'logged_ready_to_share',
            issued: [
              { proforma_number: 'PF-NV-1404-1001', order_id: 'ord_1', order_number: 'NV-1404-1001', recipient_email: 'sara@example.ir' },
              { proforma_number: 'PF-NV-1404-1002', order_id: 'ord_2', order_number: 'NV-1404-1002', recipient_email: 'ali@example.ir' },
            ],
            failed: [],
          },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const origPrint = window.print;
    const printSpy = vi.fn();
    window.print = printSpy;
    const origRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    }) as typeof window.requestAnimationFrame;

    try {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const { container } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <ToastProvider>
              <OrdersPage />
            </ToastProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await screen.findByText('NV-1404-1001');
      fireEvent.click(screen.getByLabelText('انتخاب همه سفارش‌های صفحه'));
      expect(await screen.findByText('۲ سفارش انتخاب شده')).toBeTruthy();

      // Quick bulk print renders 2 page-break proforma sheets and invokes print
      fireEvent.click(screen.getByRole('button', { name: 'چاپ پیش‌فاکتور دسته‌جمعی' }));
      await waitFor(() => {
        expect(printSpy).toHaveBeenCalledTimes(1);
      });
      expect(container.querySelectorAll('.print-page-break').length).toBe(2);

      // Open bulk proforma modal, verify preview switching, and send bulk proformas
      fireEvent.click(screen.getByRole('button', { name: 'صدور و ارسال دسته‌جمعی' }));
      expect(await screen.findByText(/چاپ و ارسال دسته‌جمعی پیش‌فاکتور/)).toBeTruthy();
      expect(screen.getByText(/پیش‌نمایش ۱ از ۲/)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'پیش‌فاکتور بعدی' }));
      expect(await screen.findByText(/پیش‌نمایش ۲ از ۲/)).toBeTruthy();

      const modalSendButtons = screen.getAllByRole('button', { name: 'صدور و ارسال دسته‌جمعی' });
      fireEvent.click(modalSendButtons[modalSendButtons.length - 1]);

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/v1/admin/orders/proforma/bulk-send',
          expect.objectContaining({ method: 'POST' }),
        );
      });
      expect(await screen.findByText(/نتیجه صدور دسته‌جمعی/)).toBeTruthy();
    } finally {
      window.print = origPrint;
      window.requestAnimationFrame = origRaf;
    }
  });

  it('links customer names to customer detail pages on OrdersPage when permitted', async () => {
    mockAuthAndOrderApi();
    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      if (String(url).startsWith('/api/v1/admin/orders?')) {
        return {
          data: [
            {
              id: 'ord_1',
              order_number: 'NV-1404-1001',
              customer_id: 'cust_42',
              customer_name: 'سارا محمدی',
              customer_email: 'sara@example.ir',
              status: 'cancelled',
              total_rial: 15_215_000,
              items_count: 1,
              created_at: '2026-04-10T10:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 15, total: 1, total_pages: 1 },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ToastProvider>
            <OrdersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const customerLink = await screen.findByRole('link', { name: 'سارا محمدی' });
    expect(customerLink.getAttribute('href')).toBe('/customers/cust_42');
    unmount();

    // Without customers.view permission, customer name renders as plain text
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_2',
        full_name: 'اپراتور سفارش',
        email: 'ops@novashop.ir',
        roles: ['orders'],
        permissions: ['orders.view'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: (p) => p === 'orders.view',
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });
    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <MemoryRouter>
          <ToastProvider>
            <OrdersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('سارا محمدی')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'سارا محمدی' })).toBeNull();
  });

  it('displays prominent top cancelled alert banner with note and date on OrderDetailPage', async () => {
    mockAuthAndOrderApi();
    const cancelledOrder: OrderDetail = {
      ...sampleOrder,
      status: 'cancelled',
      events: [
        ...sampleOrder.events,
        {
          id: 'ev_cancel_1',
          event_type: 'status_changed',
          from_status: 'pending_payment',
          to_status: 'cancelled',
          note: 'درخواست لغو توسط مشتری',
          created_at: '2026-04-12T08:30:00.000Z',
        },
      ],
    };
    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      if (url === '/api/v1/admin/orders/ord_1') {
        return { data: cancelledOrder } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/ord_1']}>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id" element={<OrderDetailPage />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner.textContent).toContain('این سفارش لغو شده است');
    expect(alertBanner.textContent).toContain('درخواست لغو توسط مشتری');
    expect(alertBanner.textContent).toContain('تاریخ لغو:');
  });

  it('downloads orders list CSV with active status and search filters from OrdersPage', async () => {
    mockAuthAndOrderApi();
    const downloadSpy = vi.spyOn(apiModule, 'apiDownloadBlob').mockResolvedValue('orders-list.csv');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ToastProvider>
            <OrdersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const csvBtn = await screen.findByRole('button', { name: 'دانلود گزارش CSV' });
    fireEvent.click(csvBtn);

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith('/api/v1/admin/orders/export.csv', 'orders-list.csv');
    });
    expect(await screen.findByText('گزارش CSV لیست سفارشات دانلود شد.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'در حال پردازش' }));
    fireEvent.change(screen.getByPlaceholderText('شماره سفارش، نام یا ایمیل...'), {
      target: { value: 'NV-1404' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'دانلود گزارش CSV' }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenLastCalledWith(
        '/api/v1/admin/orders/export.csv?status=processing&q=NV-1404',
        'orders-list-processing.csv',
      );
    });
  });

  it('downloads orders Excel (XLSX) report with active status and search filters from OrdersPage', async () => {
    mockAuthAndOrderApi();
    const downloadSpy = vi.spyOn(apiModule, 'apiDownloadBlob').mockResolvedValue('orders-report.xlsx');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ToastProvider>
            <OrdersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const xlsxBtn = await screen.findByRole('button', { name: 'خروجی اکسل (XLSX)' });
    fireEvent.click(xlsxBtn);

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith('/api/v1/admin/orders/export.xlsx', 'orders-report.xlsx');
    });
    expect(await screen.findByText('فایل اکسل (XLSX) گزارش سفارشات و اقلام فاکتور دانلود شد.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'در حال پردازش' }));
    fireEvent.change(screen.getByPlaceholderText('شماره سفارش، نام یا ایمیل...'), {
      target: { value: 'NV-1404' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'خروجی اکسل (XLSX)' }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenLastCalledWith(
        '/api/v1/admin/orders/export.xlsx?status=processing&q=NV-1404',
        'orders-report-processing.xlsx',
      );
    });
  });
});

describe('Page Loading & Fetch Progress UI', () => {
  it('renders branded FullScreenLoader and PageLoadingState variants cleanly in Persian', () => {
    render(<FullScreenLoader />);
    expect(screen.getByText('در حال آماده‌سازی پنل مدیریت...')).toBeTruthy();
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');

    cleanup();

    render(
      <PageLoadingState
        variant="dashboard"
        title="در حال دریافت خلاصه وضعیت فروشگاه..."
        subtitle="آمار فروش در حال بارگذاری است"
      />,
    );
    expect(screen.getByText('در حال دریافت خلاصه وضعیت فروشگاه...')).toBeTruthy();
    expect(screen.getByText('آمار فروش در حال بارگذاری است')).toBeTruthy();
  });

  it('shows TopFetchProgressBar while React Query fetches and hides it when resolved', async () => {
    let resolveFetch!: (val: string) => void;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    function SampleFetchedPage() {
      const { data, isLoading } = useQuery({
        queryKey: ['loading-demo'],
        queryFn: () =>
          new Promise<string>((resolve) => {
            resolveFetch = resolve;
          }),
      });
      return isLoading ? <PageLoadingState title="در حال دریافت اطلاعات نمونه..." /> : <div>{data}</div>;
    }

    render(
      <QueryClientProvider client={qc}>
        <TopFetchProgressBar />
        <SampleFetchedPage />
      </QueryClientProvider>,
    );

    expect(screen.getByText('در حال دریافت اطلاعات نمونه...')).toBeTruthy();
    expect(await screen.findByRole('progressbar')).toBeTruthy();

    resolveFetch('داده‌ها با موفقیت دریافت شد');

    expect(await screen.findByText('داده‌ها با موفقیت دریافت شد')).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole('progressbar')).toBeNull();
    });
  });
});

describe('CouponsPage Bulk Category & Customer Targeting', () => {
  it('selects multiple coupons and bulk assigns product categories and specific customers', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر فروشگاه',
        email: 'admin@novashop.ir',
        roles: ['owner'],
        permissions: ['coupons.manage'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });

    const bulkCalls: Array<{ url: string; body: unknown }> = [];
    const createCalls: Array<{ url: string; body: unknown }> = [];

    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (url === '/api/v1/admin/coupons/targets') {
        return {
          data: {
            categories: [
              { id: 'cat_elec', name: 'لوازم الکترونیک', slug: 'electronics', parent_id: null },
              { id: 'cat_watch', name: 'ساعت هوشمند', slug: 'smartwatch', parent_id: null },
            ],
            customers: [
              { id: 'cust_sara', full_name: 'سارا محمدی', email: 'sara@example.ir', phone: '09121234567', is_active: 1 },
              { id: 'cust_ali', full_name: 'علی رضایی', email: 'ali@example.ir', phone: '09129876543', is_active: 1 },
            ],
          },
        } as never;
      }
      if (url.startsWith('/api/v1/admin/coupons?')) {
        return {
          data: [
            {
              id: 'cpn_1',
              code: 'YALDA15',
              discount_type: 'percent',
              amount: 15,
              starts_at: null,
              expires_at: null,
              usage_limit: 50,
              usage_count: 3,
              per_customer_limit: 1,
              min_cart_total_rial: null,
              exclude_sale_items: 0,
              free_shipping: 0,
              is_active: 1,
              category_ids: [],
              customer_ids: [],
              target_categories: [],
              target_customers: [],
            },
            {
              id: 'cpn_2',
              code: 'VIP20',
              discount_type: 'percent',
              amount: 20,
              starts_at: null,
              expires_at: null,
              usage_limit: 10,
              usage_count: 1,
              per_customer_limit: 1,
              min_cart_total_rial: null,
              exclude_sale_items: 0,
              free_shipping: 1,
              is_active: 1,
              category_ids: ['cat_elec'],
              customer_ids: ['cust_sara'],
              target_categories: [{ id: 'cat_elec', name: 'لوازم الکترونیک' }],
              target_customers: [{ id: 'cust_sara', full_name: 'سارا محمدی', email: 'sara@example.ir' }],
            },
          ],
          meta: { page: 1, limit: 15, total: 2, total_pages: 1 },
          links: { self: url, next: null, prev: null },
        } as never;
      }
      if (url === '/api/v1/admin/coupons/bulk-targets' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        bulkCalls.push({ url, body });
        return { data: { updated_count: 2, updated_ids: body.coupon_ids, coupons: [] } } as never;
      }
      if (url === '/api/v1/admin/coupons' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        createCalls.push({ url, body });
        return { data: { id: 'cpn_3', code: body.code } } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter>
            <CouponsPage />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('YALDA15')).toBeTruthy();
    expect(screen.getByText('همه کالاها و مشتریان')).toBeTruthy();
    expect(screen.getByText('۱ دسته‌بندی · ۱ مشتری')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('انتخاب کد تخفیف YALDA15'));
    fireEvent.click(screen.getByLabelText('انتخاب کد تخفیف VIP20'));

    expect(screen.getByText('۲ کد تخفیف انتخاب شده')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'تنظیم گروهی هردو' }));
    expect(await screen.findByText(/تخصیص گروهی دسته‌بندی و مشتری/)).toBeTruthy();

    fireEvent.click(screen.getByText('ساعت هوشمند'));
    fireEvent.click(screen.getByText('علی رضایی'));

    fireEvent.click(screen.getByRole('button', { name: 'اعمال تغییرات گروهی' }));

    await waitFor(() => {
      expect(bulkCalls.length).toBe(1);
    });
    expect(bulkCalls[0].body).toEqual({
      coupon_ids: ['cpn_1', 'cpn_2'],
      category_targets: { mode: 'add', category_ids: ['cat_watch'] },
      customer_targets: { mode: 'add', customer_ids: ['cust_ali'] },
    });

    await waitFor(() => {
      expect(screen.queryByText('۲ کد تخفیف انتخاب شده')).toBeNull();
    });

    // Also verify create modal passes category_ids and customer_ids
    fireEvent.click(screen.getByRole('button', { name: 'ایجاد کد تخفیف' }));
    expect(await screen.findByText('ایجاد کد تخفیف جدید')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('YALDA1404'), { target: { value: 'SPRING25' } });
    fireEvent.click(screen.getByText('لوازم الکترونیک'));
    fireEvent.click(screen.getByText('سارا محمدی'));
    fireEvent.click(screen.getByRole('button', { name: 'ثبت کد تخفیف' }));

    await waitFor(() => {
      expect(createCalls.length).toBe(1);
    });
    expect(createCalls[0].body).toMatchObject({
      code: 'SPRING25',
      category_ids: ['cat_elec'],
      customer_ids: ['cust_sara'],
    });
  });
});

describe('SetupPage Password & Confirmation Rule Checklist', () => {
  it('shows live rule satisfaction, error states, match check, and password visibility toggles', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: false,
      user: null,
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => false,
      hasAnyPermission: () => false,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });

    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>
            <SetupPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>,
    );

    // 1) Initial empty state: shows rule guidance without error banner
    expect(screen.getByText('رمز عبور باید شامل موارد زیر باشد:')).toBeTruthy();
    expect(screen.getByText('حداقل ۸ کاراکتر')).toBeTruthy();
    expect(screen.getByText('حداقل ۱ حرف (فارسی یا انگلیسی)')).toBeTruthy();
    expect(screen.getByText('حداقل ۱ عدد')).toBeTruthy();
    expect(screen.queryByLabelText('رمز عبور معتبر است')).toBeNull();
    expect(screen.queryByLabelText('رمز عبور نامعتبر است')).toBeNull();

    const inputs = document.querySelectorAll('input[type="password"]');
    const passInput = inputs[0] as HTMLInputElement;
    const confirmInput = inputs[1] as HTMLInputElement;

    // 2) Weak password -> shows invalid icon + error text + unmet rules highlighted
    fireEvent.change(passInput, { target: { value: 'weakpass' } });
    expect(await screen.findByLabelText('رمز عبور نامعتبر است')).toBeTruthy();
    expect(screen.getByText('رمز عبور شرایط امنیتی لازم را ندارد.')).toBeTruthy();

    // 3) Strong password -> shows valid icon and clears error text
    fireEvent.change(passInput, { target: { value: 'StrongPass1' } });
    expect(await screen.findByLabelText('رمز عبور معتبر است')).toBeTruthy();
    expect(screen.queryByText('رمز عبور شرایط امنیتی لازم را ندارد.')).toBeNull();

    // 4) Mismatched vs matched confirmation feedback
    fireEvent.change(confirmInput, { target: { value: 'Different1' } });
    expect(await screen.findByLabelText('تکرار رمز عبور مطابقت ندارد')).toBeTruthy();
    expect(screen.getByText('رمز عبور و تکرار آن یکسان نیستند.')).toBeTruthy();

    fireEvent.change(confirmInput, { target: { value: 'StrongPass1' } });
    expect(await screen.findByLabelText('تکرار رمز عبور مطابقت دارد')).toBeTruthy();
    expect(screen.getByText('با رمز عبور واردشده یکسان است')).toBeTruthy();

    // 5) Toggle password visibility
    fireEvent.click(screen.getByRole('button', { name: 'نمایش رمز عبور' }));
    expect(passInput.type).toBe('text');
  });
});

describe('Monthly Sales Analysis Recharts (Dashboard & Reports)', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }
  });

  const sampleMonthlySeries = [
    { key: '1405-05', label: 'مرداد ۱۴۰۵', short_label: 'مرداد', orders_count: 2, revenue_rial: 28_400_000 },
    { key: '1405-06', label: 'شهریور ۱۴۰۵', short_label: 'شهریور', orders_count: 4, revenue_rial: 53_200_000 },
    { key: '1405-07', label: 'مهر ۱۴۰۵', short_label: 'مهر', orders_count: 3, revenue_rial: 30_650_000 },
    { key: '1405-08', label: 'آبان ۱۴۰۵', short_label: 'آبان', orders_count: 5, revenue_rial: 65_900_000 },
    { key: '1405-09', label: 'آذر ۱۴۰۵', short_label: 'آذر', orders_count: 4, revenue_rial: 40_000_000 },
    { key: '1405-10', label: 'دی ۱۴۰۵', short_label: 'دی', orders_count: 6, revenue_rial: 78_500_000 },
  ];

  function mockDashboardAndReportsAuth() {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر فروشگاه',
        email: 'admin@novashop.ir',
        roles: ['owner'],
        permissions: ['dashboard.view', 'reports.view', 'orders.view'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });
  }

  it('renders Recharts monthly sales chart on DashboardPage and supports switching month range and chart type', async () => {
    mockDashboardAndReportsAuth();
    const fetchedUrls: string[] = [];

    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      fetchedUrls.push(url);
      return {
        data: {
          kpis: {
            today_revenue_rial: 34_900_000,
            week_revenue_rial: 120_000_000,
            month_revenue_rial: 195_000_000,
            awaiting_processing_count: 3,
            low_stock_count: 2,
            new_customers_30d: 7,
          },
          monthly_sales: sampleMonthlySeries,
          recent_orders: [],
          pending_comments: [],
        },
      } as never;
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('تحلیل فروش ماهانه')).toBeTruthy();
    expect(container.querySelector('.recharts-responsive-container')).toBeTruthy();
    expect(fetchedUrls).toContain('/api/v1/admin/reports/dashboard?months=6');

    fireEvent.click(screen.getByRole('button', { name: 'نمودار ستونی' }));
    expect(screen.getByRole('button', { name: 'نمودار ستونی' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: '۱۲ ماه اخیر' }));
    await waitFor(() => {
      expect(fetchedUrls).toContain('/api/v1/admin/reports/dashboard?months=12');
    });

    fireEvent.click(screen.getByRole('button', { name: 'این ماه' }));
    await waitFor(() => {
      expect(fetchedUrls).toContain('/api/v1/admin/reports/dashboard?preset=this_month');
    });
  });

  it('renders Recharts monthly sales analysis chart and top products chart/table on ReportsPage', async () => {
    mockDashboardAndReportsAuth();
    const fetchedUrls: string[] = [];

    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      fetchedUrls.push(url);
      return {
        data: {
          summary: {
            net_revenue_rial: 296_650_000,
            previous_revenue_rial: 240_000_000,
            total_orders: 24,
            paid_orders: 20,
            previous_orders: 19,
            avg_order_value_rial: 14_832_500,
            previous_avg_order_value_rial: 12_631_579,
            unique_customers: 18,
            previous_unique_customers: 14,
            revenue_growth_percent: 23.6,
            orders_growth_percent: 26.3,
            aov_growth_percent: 17.4,
            customers_growth_percent: 28.6,
          },
          timeseries: sampleMonthlySeries,
          status_counts: [{ status: 'completed', count: 10 }],
          top_products: [
            {
              product_id: 'prd_1',
              product_name: 'ماگ سرامیکی دست‌ساز',
              sku: 'MUG-01',
              category_name: 'سرامیک',
              qty_sold: 24,
              orders_count: 14,
              unique_customers: 12,
              revenue_rial: 42_000_000,
              avg_unit_price_rial: 1_750_000,
              revenue_share_percent: 42,
            },
            {
              product_id: 'prd_2',
              product_name: 'کیف دوشی چرم طبیعی',
              sku: 'BAG-09',
              category_name: 'چرم',
              qty_sold: 6,
              orders_count: 6,
              unique_customers: 5,
              revenue_rial: 58_000_000,
              avg_unit_price_rial: 9_666_667,
              revenue_share_percent: 58,
            },
          ],
          top_customers: [],
          coupon_usage: [],
        },
      } as never;
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <ReportsPage />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('تحلیل فروش ماهانه (تقویم جلالی)')).toBeTruthy();
    expect(screen.getByText('درآمد خالص بازه')).toBeTruthy();
    expect(screen.getByText('میانگین سبد خرید')).toBeTruthy();
    expect(screen.getByText('نرخ رشد فروش')).toBeTruthy();
    expect(screen.getByText('سفارش‌های معتبر')).toBeTruthy();
    expect(screen.getAllByText('+۲۳.۶٪').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('۱۸ خریدار یکتا')).toBeTruthy();
    expect(screen.getByText('تحلیل محصولات پرفروش و محبوب مشتریان')).toBeTruthy();
    expect(container.querySelectorAll('.recharts-responsive-container').length).toBeGreaterThanOrEqual(2);
    expect(fetchedUrls[0]).toBe('/api/v1/admin/reports/sales?group_by=month&calendar=jalali&preset=this_year');
    expect(screen.getByText(/دی ۱۴۰۵/)).toBeTruthy();

    // Switch Jalali range presets and verify URL updates with auto-granularity
    fireEvent.click(screen.getByRole('button', { name: 'امروز' }));
    await waitFor(() => {
      expect(fetchedUrls).toContain('/api/v1/admin/reports/sales?group_by=hour&calendar=jalali&preset=today');
    });
    fireEvent.click(screen.getByRole('button', { name: 'این هفته' }));
    await waitFor(() => {
      expect(fetchedUrls).toContain('/api/v1/admin/reports/sales?group_by=day&calendar=jalali&preset=this_week');
    });
    fireEvent.click(screen.getByRole('button', { name: 'امسال' }));
    await waitFor(() => {
      expect(screen.getByText('تحلیل فروش ماهانه (تقویم جلالی)')).toBeTruthy();
    });

    // Revenue leader initially is leather bag
    expect(screen.getAllByText('کیف دوشی چرم طبیعی').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('۵۸٪')).toBeTruthy();
    expect(screen.getByText('۴۲٪')).toBeTruthy();

    // Switch metric to customer popularity -> ceramic mug becomes #1
    fireEvent.click(screen.getByRole('button', { name: 'محبوبیت مشتریان' }));
    expect(screen.getByRole('button', { name: 'محبوبیت مشتریان' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('محبوب‌ترین محصول مشتریان')).toBeTruthy();
    expect(screen.getAllByText('ماگ سرامیکی دست‌ساز').length).toBeGreaterThanOrEqual(2);

    // Switch metric to quantity sold
    fireEvent.click(screen.getByRole('button', { name: 'تعداد فروش' }));
    expect(screen.getByText('پرتیراژترین محصول')).toBeTruthy();
  });
});

describe('Blog ArticlePreviewModal (Magazine Live Preview)', () => {
  it('renders rich TipTap JSON safely, toggles desktop/mobile and reading theme, and triggers publish', () => {
    const onClose = vi.fn();
    const onPublish = vi.fn();

    render(
      <ThemeProvider>
        <ArticlePreviewModal
          open
          onClose={onClose}
          title="راهنمای انتخاب هدفون مناسب برای کار طولانی"
          slug="best-headphones-guide"
          excerpt="مقایسه کاربردی کیفیت صدا، ارگونومی و عمر باتری در مدل‌های جدید."
          coverUrl={null}
          contentJson={{
            type: 'doc',
            content: [
              { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'معیارهای اصلی انتخاب' }] },
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'کیفیت صدا و راحتی گوشی‌ها مهم‌ترین نکات هستند. ' },
                  {
                    type: 'text',
                    text: 'لینک ناامن',
                    marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
                  },
                ],
              },
              {
                type: 'blockquote',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'یک هدفون خوب باید ساعت‌ها بدون خستگی همراه شما باشد.' }] }],
              },
            ],
          }}
          authorName="سارا محمدی"
          storeName="نواشاپ"
          status="draft"
          publishedAt={null}
          categories={['راهنمای خرید']}
          tags={['صوت', 'هدفون']}
          wordCount={420}
          readingTimeMinutes={3}
          metaTitle=""
          metaDescription=""
          persianDigits
          dirty
          canPublish
          publishing={false}
          onPublish={onPublish}
        />
      </ThemeProvider>,
    );

    expect(screen.getByText('پیش‌نمایش زنده مقاله')).toBeTruthy();
    expect(screen.getByText('مجله نواشاپ')).toBeTruthy();
    expect(screen.getAllByText('راهنمای انتخاب هدفون مناسب برای کار طولانی').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('معیارهای اصلی انتخاب')).toBeTruthy();
    expect(screen.getByText(/یک هدفون خوب باید ساعت‌ها/)).toBeTruthy();
    expect(screen.getByText('نویسنده: سارا محمدی')).toBeTruthy();
    expect(screen.getByText('#هدفون')).toBeTruthy();
    // Unsafe javascript: protocol link must NOT render as an anchor tag
    expect(screen.queryByRole('link', { name: 'لینک ناامن' })).toBeNull();
    expect(screen.getByText(/best-headphones-guide/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'موبایل' }));
    expect(screen.getByRole('button', { name: 'موبایل' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'تاریک' }));
    expect(screen.getByRole('button', { name: 'تاریک' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'انتشار مقاله' }));
    expect(onPublish).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'بستن پیش‌نمایش' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('AuditPage Live Monitoring & System Logs Stream', () => {
  class MockEventSource {
    static instances: MockEventSource[] = [];
    url: string;
    withCredentials: boolean;
    onopen: ((ev: Event) => void) | null = null;
    onerror: ((ev: Event) => void) | null = null;
    closed = false;
    private listeners = new Map<string, Set<(ev: MessageEvent) => void>>();

    constructor(url: string, init?: { withCredentials?: boolean }) {
      this.url = url;
      this.withCredentials = Boolean(init?.withCredentials);
      MockEventSource.instances.push(this);
    }

    addEventListener(type: string, cb: EventListener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(cb as (ev: MessageEvent) => void);
    }

    removeEventListener(type: string, cb: EventListener) {
      this.listeners.get(type)?.delete(cb as (ev: MessageEvent) => void);
    }

    emit(type: string, data: unknown) {
      const ev = new MessageEvent(type, { data: JSON.stringify(data) });
      for (const cb of this.listeners.get(type) || []) {
        cb(ev);
      }
    }

    close() {
      this.closed = true;
    }
  }

  let origEventSource: typeof EventSource | undefined;

  beforeEach(() => {
    MockEventSource.instances = [];
    origEventSource = globalThis.EventSource;
    globalThis.EventSource = MockEventSource as unknown as typeof EventSource;
  });

  afterEach(() => {
    if (origEventSource) {
      globalThis.EventSource = origEventSource;
    } else {
      delete (globalThis as { EventSource?: typeof EventSource }).EventSource;
    }
  });

  it('streams live system logs, expands JSON meta, filters by source/level/search, pauses/resumes, and refreshes audit trail', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر امنیت',
        email: 'sec@novashop.ir',
        roles: ['owner'],
        permissions: ['audit.view'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });

    let auditFetchCount = 0;
    let snapshotFetchCount = 0;
    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      if (url.startsWith('/api/v1/admin/audit-logs/live-snapshot')) {
        snapshotFetchCount += 1;
        return {
          data: {
            logs: [
              {
                id: 'log_snap_1',
                ts: '2026-04-10T10:05:00.000Z',
                level: 'info',
                source: 'http',
                event: 'http.request',
                message: 'GET /api/v1/store/products -> 200 (8ms)',
                actor: null,
                request_id: 'req_snap_1',
                method: 'GET',
                path: '/api/v1/store/products',
                status_code: 200,
                duration_ms: 8,
                ip: '127.0.0.1',
                meta: { status: 200 },
              },
            ],
            stats: { buffered_total: 1, error_count: 0, warn_count: 0, security_count: 0, active_subscribers: 1 },
          },
        } as never;
      }
      if (url.startsWith('/api/v1/admin/audit-logs?')) {
        auditFetchCount += 1;
        return {
          data: [
            {
              id: 'aud_1',
              actor_type: 'staff',
              actor_email: 'sec@novashop.ir',
              action: 'orders.status_changed',
              resource_type: 'order',
              resource_id: 'ord_1',
              ip: '127.0.0.1',
              request_id: 'req_aud_1',
              diff: { from: 'pending_payment', to: 'processing' },
              created_at: '2026-04-10T10:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 25, total: 1, total_pages: 1 },
          links: { self: url, next: null, prev: null },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AuditPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('مانیتورینگ زنده و لاگ‌های سیستمی')).toBeTruthy();
    expect(MockEventSource.instances.length).toBe(1);
    const es = MockEventSource.instances[0];
    expect(es.url).toBe('/api/v1/admin/audit-logs/stream');
    expect(es.withCredentials).toBe(true);

    // Emit initial snapshot frame
    es.emit('init', {
      logs: [
        {
          id: 'log_1',
          ts: '2026-04-10T10:00:00.000Z',
          level: 'warn',
          source: 'security',
          event: 'auth.failed',
          message: 'POST /api/v1/admin/auth/login -> 401',
          actor: 'bad@test.ir',
          request_id: 'req_sec_1',
          method: 'POST',
          path: '/api/v1/admin/auth/login',
          status_code: 401,
          duration_ms: 14,
          ip: '127.0.0.1',
          meta: { reason: 'INVALID_PASSWORD', password: '[REDACTED]' },
        },
      ],
    });

    expect(await screen.findByText('متصل · پخش زنده')).toBeTruthy();
    expect(screen.getByText('POST /api/v1/admin/auth/login -> 401')).toBeTruthy();

    // Expand JSON metadata
    fireEvent.click(screen.getByRole('button', { name: /جزئیات/ }));
    expect(screen.getByText(/"INVALID_PASSWORD"/)).toBeTruthy();

    // Emit a live error event from system
    es.emit('system_log', {
      id: 'log_2',
      ts: '2026-04-10T10:01:00.000Z',
      level: 'error',
      source: 'system',
      event: 'server.error',
      message: 'خطای آزمایشی سرور ۵۰۰',
      actor: null,
      request_id: 'req_err_1',
      method: 'GET',
      path: '/api/v1/boom',
      status_code: 500,
      duration_ms: 5,
      ip: '127.0.0.1',
      meta: {},
    });
    expect(await screen.findByText('خطای آزمایشی سرور ۵۰۰')).toBeTruthy();

    // Filter by level = error
    fireEvent.change(screen.getByLabelText('فیلتر سطح لاگ'), { target: { value: 'error' } });
    expect(screen.getByText('خطای آزمایشی سرور ۵۰۰')).toBeTruthy();
    expect(screen.queryByText('POST /api/v1/admin/auth/login -> 401')).toBeNull();
    fireEvent.change(screen.getByLabelText('فیلتر سطح لاگ'), { target: { value: 'all' } });

    // Pause stream, emit another log -> increments queued badge, then resume -> syncs snapshot
    fireEvent.click(screen.getByRole('button', { name: 'توقف موقت' }));
    expect(screen.getByText('پخش متوقف‌شده')).toBeTruthy();

    es.emit('system_log', {
      id: 'log_3',
      ts: '2026-04-10T10:02:00.000Z',
      level: 'info',
      source: 'audit',
      event: 'orders.updated',
      message: 'ممیزی orders.updated',
      actor: 'sec@novashop.ir',
      request_id: 'req_3',
      method: null,
      path: null,
      status_code: null,
      duration_ms: null,
      ip: '127.0.0.1',
      meta: {},
    });
    expect(await screen.findByText(/۱ جدید/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /ادامه جریان/ }));
    await waitFor(() => {
      expect(snapshotFetchCount).toBeGreaterThanOrEqual(1);
    });

    // Audit event triggers audit table query invalidation
    const prevAuditFetches = auditFetchCount;
    es.emit('audit_event', { id: 'aud_live', action: 'orders.updated' });
    await waitFor(() => {
      expect(auditFetchCount).toBeGreaterThan(prevAuditFetches);
    });
  });
});

describe('ConversionFunnelChart on DashboardPage & ReportsPage', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }
  });

  const sampleFunnel = {
    stages: [
      {
        key: 'product_view',
        label: 'بازدید محصول',
        description: 'مشاهده صفحه جزئیات محصولات توسط کاربران',
        count: 200,
        percent_of_top: 100,
        conversion_from_prev_percent: 100,
        dropoff_percent: 0,
        dropoff_count: 0,
      },
      {
        key: 'add_to_cart',
        label: 'افزودن به سبد خرید',
        description: 'افزودن کالا به سبد خرید فعال',
        count: 80,
        percent_of_top: 40,
        conversion_from_prev_percent: 40,
        dropoff_percent: 60,
        dropoff_count: 120,
      },
      {
        key: 'checkout_started',
        label: 'شروع تسویه و ثبت سفارش',
        description: 'انتقال سبد به مرحله ثبت سفارش و صدور فاکتور',
        count: 40,
        percent_of_top: 20,
        conversion_from_prev_percent: 50,
        dropoff_percent: 50,
        dropoff_count: 40,
      },
      {
        key: 'payment_completed',
        label: 'پرداخت نهایی موفق',
        description: 'تایید و تکمیل پرداخت موفق سفارش',
        count: 25,
        percent_of_top: 12.5,
        conversion_from_prev_percent: 62.5,
        dropoff_percent: 37.5,
        dropoff_count: 15,
      },
    ],
    overall_conversion_percent: 12.5,
    view_to_cart_percent: 40,
    cart_to_checkout_percent: 50,
    checkout_to_payment_percent: 62.5,
    cart_abandonment_percent: 68.8,
  };

  function mockAnalyticsAuth() {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر فروشگاه',
        email: 'admin@novashop.ir',
        roles: ['owner'],
        permissions: ['dashboard.view', 'reports.view', 'orders.view'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });
  }

  it('renders conversion funnel stages, percentages, and bar/funnel toggle on DashboardPage and ReportsPage', async () => {
    mockAnalyticsAuth();
    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      if (url.startsWith('/api/v1/admin/reports/dashboard')) {
        return {
          data: {
            kpis: {
              today_revenue_rial: 10_000_000,
              week_revenue_rial: 50_000_000,
              month_revenue_rial: 120_000_000,
              awaiting_processing_count: 2,
              low_stock_count: 1,
              new_customers_30d: 5,
            },
            monthly_sales: [{ key: '1405-10', label: 'دی ۱۴۰۵', short_label: 'دی', orders_count: 4, revenue_rial: 40_000_000 }],
            conversion_funnel: sampleFunnel,
            recent_orders: [],
            pending_comments: [],
          },
        } as never;
      }
      if (url.startsWith('/api/v1/admin/reports/sales')) {
        return {
          data: {
            summary: {
              net_revenue_rial: 120_000_000,
              previous_revenue_rial: 100_000_000,
              total_orders: 40,
              paid_orders: 25,
              previous_orders: 30,
              avg_order_value_rial: 4_800_000,
              previous_avg_order_value_rial: 4_000_000,
              unique_customers: 22,
              previous_unique_customers: 18,
              revenue_growth_percent: 20,
              orders_growth_percent: 33.3,
              aov_growth_percent: 20,
              customers_growth_percent: 22.2,
            },
            timeseries: [{ key: '1405-10', label: 'دی ۱۴۰۵', short_label: 'دی', orders_count: 25, revenue_rial: 120_000_000 }],
            conversion_funnel: sampleFunnel,
            status_counts: [{ status: 'completed', count: 25 }],
            top_products: [],
            top_customers: [],
            coupon_usage: [],
          },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('قیف تبدیل سبد خرید و پرداخت')).toBeTruthy();
    expect(screen.getByText('بازدید محصول')).toBeTruthy();
    expect(screen.getByText('افزودن به سبد خرید')).toBeTruthy();
    expect(screen.getByText('شروع تسویه و ثبت سفارش')).toBeTruthy();
    expect(screen.getByText('پرداخت نهایی موفق')).toBeTruthy();
    expect(screen.getAllByText('۱۲.۵٪').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('۶۸.۸٪')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'مقایسه ستونی' }));
    expect(screen.getByRole('button', { name: 'مقایسه ستونی' }).getAttribute('aria-pressed')).toBe('true');

    unmount();

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <ReportsPage />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('قیف تبدیل سبد خرید و پرداخت')).toBeTruthy();
    expect(screen.getByText('بازدید محصول')).toBeTruthy();
    expect(screen.getByText('پرداخت نهایی موفق')).toBeTruthy();
    expect(screen.getAllByText('۱۲.۵٪').length).toBeGreaterThanOrEqual(2);
  });

  it('filters conversion funnel independently by today, this_month, and last_3_months on DashboardPage and ReportsPage', async () => {
    mockAnalyticsAuth();
    const requestedUrls: string[] = [];
    const todayFunnel = {
      ...sampleFunnel,
      overall_conversion_percent: 22.5,
      cart_abandonment_percent: 50,
    };

    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      requestedUrls.push(url);
      if (url.startsWith('/api/v1/admin/reports/dashboard/funnel')) {
        return {
          data: {
            range: 'today',
            label: 'امروز (۸ دی ۱۴۰۵)',
            from_iso: '2026-12-28T20:30:00.000Z',
            to_iso: '2026-12-29T20:29:59.999Z',
            funnel: todayFunnel,
          },
        } as never;
      }
      if (url.startsWith('/api/v1/admin/reports/dashboard')) {
        return {
          data: {
            kpis: {
              today_revenue_rial: 10_000_000,
              week_revenue_rial: 50_000_000,
              month_revenue_rial: 120_000_000,
              awaiting_processing_count: 2,
              low_stock_count: 1,
              new_customers_30d: 5,
            },
            monthly_sales: [],
            conversion_funnel: sampleFunnel,
            recent_orders: [],
            pending_comments: [],
          },
        } as never;
      }
      if (url.startsWith('/api/v1/admin/reports/sales/funnel')) {
        return {
          data: {
            range: 'last_3_months',
            label: '۳ ماه اخیر (آبان تا دی ۱۴۰۵)',
            from_iso: '2026-10-23T20:30:00.000Z',
            to_iso: '2026-12-29T20:29:59.999Z',
            funnel: todayFunnel,
          },
        } as never;
      }
      if (url.startsWith('/api/v1/admin/reports/sales')) {
        return {
          data: {
            timeseries: [],
            conversion_funnel: sampleFunnel,
            status_counts: [{ status: 'completed', count: 25 }],
            top_products: [],
            top_customers: [],
            coupon_usage: [],
          },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('قیف تبدیل سبد خرید و پرداخت')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'فیلتر قیف: امروز' }));
    await waitFor(() => {
      expect(requestedUrls).toContain('/api/v1/admin/reports/dashboard/funnel?range=today');
    });
    expect(await screen.findByText(/امروز \(۸ دی ۱۴۰۵\)/)).toBeTruthy();
    expect(screen.getByText('۲۲.۵٪')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'فیلتر قیف: این ماه' }));
    await waitFor(() => {
      expect(requestedUrls).toContain('/api/v1/admin/reports/dashboard/funnel?range=this_month');
    });

    unmount();

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <ReportsPage />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('قیف تبدیل سبد خرید و پرداخت')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'فیلتر قیف: ۳ ماه اخیر' }));
    await waitFor(() => {
      expect(requestedUrls).toContain('/api/v1/admin/reports/sales/funnel?range=last_3_months');
    });
    expect(await screen.findByText(/۳ ماه اخیر \(آبان تا دی ۱۴۰۵\)/)).toBeTruthy();
    expect(screen.getByText('۲۲.۵٪')).toBeTruthy();
  });
});

describe('Offline Persian TinyASR Voice Input & Waveform Canvas', () => {
  function createMockEngine() {
    const listeners = new Set<(snap: TinyAsrEngineSnapshot) => void>();
    let snap: TinyAsrEngineSnapshot = {
      status: 'ready',
      progress: null,
      transcript: { committedText: '', openText: '', tailText: '', fullText: '' },
      error: null,
      modelCached: true,
      ready: true,
      relaxedSimd: true,
    };

    const emit = (patch: Partial<TinyAsrEngineSnapshot>) => {
      snap = { ...snap, ...patch };
      listeners.forEach((fn) => fn(snap));
    };

    const engine = {
      getSnapshot: () => snap,
      subscribe: (fn: (s: TinyAsrEngineSnapshot) => void) => {
        listeners.add(fn);
        fn(snap);
        return () => listeners.delete(fn);
      },
      ensureReady: vi.fn(async () => undefined),
      startSession: vi.fn(async () => {
        emit({
          status: 'recording',
          transcript: {
            committedText: 'سلام',
            openText: 'این یک متن',
            tailText: 'آزمایشی است',
            fullText: 'سلام این یک متن آزمایشی است',
          },
        });
      }),
      pushAudioChunk: vi.fn(),
      stopSession: vi.fn(async () => {
        emit({ status: 'ready' });
        return 'سلام این یک متن آزمایشی است';
      }),
      cancelSession: vi.fn(() => {
        emit({
          status: 'ready',
          transcript: { committedText: '', openText: '', tailText: '', fullText: '' },
        });
      }),
      resetTranscript: vi.fn(() => {
        emit({ transcript: { committedText: '', openText: '', tailText: '', fullText: '' } });
      }),
      dispose: vi.fn(),
      __emit: emit,
    };

    return engine;
  }

  function mockCanvasContext() {
    const drawCalls: string[] = [];
    const fakeCtx = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      roundRect: vi.fn(() => {
        drawCalls.push('roundRect');
      }),
      rect: vi.fn(() => {
        drawCalls.push('rect');
      }),
      fill: vi.fn(),
      stroke: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      fillRect: vi.fn(),
      createLinearGradient: vi.fn(() => ({
        addColorStop: vi.fn(),
      })),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx);
    return { fakeCtx, drawCalls };
  }

  it('applies commit, replace, partial, join, and reset events accurately for Persian transcript state', () => {
    let state = createEmptyTranscriptState();
    state = applyTinyAsrEvents(state, [
      {
        type: 'commit',
        words: [{ text: 'سلام' }, { text: '،', join: true }, { text: 'سفارش' }],
      },
      {
        type: 'partial',
        open: [{ text: 'شما' }],
        tail: [{ text: 'ثبت' }, { text: 'شد' }],
      },
    ]);

    expect(buildTranscriptSnapshot(state)).toEqual({
      committedText: 'سلام، سفارش',
      openText: 'شما',
      tailText: 'ثبت شد',
      fullText: 'سلام، سفارش شما ثبت شد',
    });

    state = applyTinyAsrEvents(state, [
      {
        type: 'replace',
        words: [{ text: 'سفارش' }, { text: 'نهایی' }, { text: 'شد' }],
      },
    ]);
    expect(buildTranscriptSnapshot(state).fullText).toBe('سفارش نهایی شد');

    state = applyTinyAsrEvents(state, [], true);
    expect(buildTranscriptSnapshot(state).fullText).toBe('');
  });

  it('merges recognized text with append/replace modes and formats durations and gzip detection', () => {
    expect(insertTranscriptText('یادداشت قبلی', 'متن جدید', 'append')).toBe('یادداشت قبلی متن جدید');
    expect(insertTranscriptText('خط اول\nخط دوم', 'خط سوم', 'append')).toBe('خط اول\nخط دوم\nخط سوم');
    expect(insertTranscriptText('متن قبلی', 'متن جایگزین', 'replace')).toBe('متن جایگزین');
    expect(insertTranscriptText('متن قبلی', '   ', 'replace')).toBe('متن قبلی');

    expect(formatRecordingDuration(0, true)).toBe('۰۰:۰۰');
    expect(formatRecordingDuration(75, true)).toBe('۰۱:۱۵');
    expect(formatRecordingDuration(75, false)).toBe('01:15');

    const gzipBytes = new Uint8Array([0x1f, 0x8b, 0x08, 0x00]).buffer;
    const rawBytes = new Uint8Array([0x00, 0x61, 0x73, 0x6d]).buffer;
    expect(isGzipBuffer(gzipBytes)).toBe(true);
    expect(isGzipBuffer(rawBytes)).toBe(false);
  });

  it('computes waveform bars with higher energy for loud signals than silence', () => {
    const silence = new Uint8Array(256).fill(128);
    const loud = new Uint8Array(256);
    for (let i = 0; i < loud.length; i += 1) {
      loud[i] = i % 2 === 0 ? 248 : 8;
    }

    const silentBars = computeWaveformBars(silence, 16);
    const loudBars = computeWaveformBars(loud, 16);
    expect(silentBars.length).toBe(16);
    expect(loudBars.length).toBe(16);
    const avgSilent = silentBars.reduce((a, b) => a + b, 0) / silentBars.length;
    const avgLoud = loudBars.reduce((a, b) => a + b, 0) / loudBars.length;
    expect(avgLoud).toBeGreaterThan(avgSilent * 5);
  });

  it('renders AudioWaveformCanvas cleanly in light and dark modes with an AnalyserNode', () => {
    const { drawCalls } = mockCanvasContext();
    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    let rafCalls = 0;
    window.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCalls += 1;
      if (rafCalls === 1) {
        cb(120);
      }
      return rafCalls;
    }) as unknown as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = vi.fn();

    const analyser = {
      frequencyBinCount: 64,
      getByteTimeDomainData: (arr: Uint8Array) => {
        arr.fill(200);
      },
    } as unknown as AnalyserNode;

    try {
      const { rerender } = render(
        <ThemeProvider>
          <AudioWaveformCanvas analyser={analyser} active={true} mode="recording" barCount={20} />
        </ThemeProvider>,
      );

      expect(screen.getByRole('img', { name: 'نمودار زنده موج صوتی در حال ضبط' })).toBeTruthy();
      expect(drawCalls.length).toBeGreaterThan(0);

      document.documentElement.classList.add('dark');
      rerender(
        <ThemeProvider>
          <AudioWaveformCanvas analyser={null} active={false} mode="processing" barCount={20} />
        </ThemeProvider>,
      );
      expect(screen.getByRole('img', { name: 'در حال نهایی‌سازی پردازش صوت' })).toBeTruthy();
    } finally {
      document.documentElement.classList.remove('dark');
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancelRaf;
    }
  });

  it('opens VoiceInputModal from controlled Textarea, allows editing preview, and inserts text in append/replace modes', async () => {
    mockCanvasContext();
    const origRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = vi.fn(() => 1) as unknown as typeof window.requestAnimationFrame;
    const mockEngine = createMockEngine();
    vi.spyOn(tinyAsrEngineModule, 'getTinyAsrEngine').mockReturnValue(mockEngine as never);

    const stopCapture = vi.fn(async () => undefined);
    vi.spyOn(tinyAsrAudioModule, 'startMicrophoneCapture').mockResolvedValue({
      analyser: {
        frequencyBinCount: 64,
        getByteTimeDomainData: (arr: Uint8Array) => arr.fill(180),
      } as unknown as AnalyserNode,
      sampleRate: 16000,
      stop: stopCapture,
    });

    function ControlledWrapper() {
      const [val, setVal] = useState('متن اولیه');
      return (
        <Textarea
          aria-label="یادداشت سفارش"
          value={val}
          onChange={(e) => setVal(e.target.value)}
        />
      );
    }

    try {
      const { rerender } = render(
        <ThemeProvider>
          <ControlledWrapper />
        </ThemeProvider>,
      );

      fireEvent.click(screen.getByRole('button', { name: 'تایپ صوتی فارسی (آفلاین)' }));

      expect(await screen.findByText('تبدیل گفتار به متن (فارسی)')).toBeTruthy();
      expect(await screen.findByRole('img', { name: 'نمودار زنده موج صوتی در حال ضبط' })).toBeTruthy();
      expect(await screen.findByText('سلام')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'پایان ضبط و پیش‌نمایش' }));

      const editor = (await screen.findByLabelText('پیش‌نمایش نهایی (قابل ویرایش پیش از درج)')) as HTMLTextAreaElement;
      expect(editor.value).toBe('سلام این یک متن آزمایشی است');
      fireEvent.change(editor, { target: { value: 'متن ویرایش‌شده صوتی' } });

      fireEvent.click(screen.getByRole('button', { name: 'تایید و درج در فیلد' }));

      const target = screen.getByLabelText('یادداشت سفارش') as HTMLTextAreaElement;
      await waitFor(() => {
        expect(target.value).toBe('متن اولیه متن ویرایش‌شده صوتی');
      });
      expect(stopCapture).toHaveBeenCalledTimes(1);

      // Re-open and choose replace mode
      fireEvent.click(screen.getByRole('button', { name: 'تایپ صوتی فارسی (آفلاین)' }));
      fireEvent.click(await screen.findByRole('button', { name: 'پایان ضبط و پیش‌نمایش' }));
      fireEvent.click(await screen.findByRole('button', { name: 'جایگزینی کل متن' }));
      fireEvent.click(screen.getByRole('button', { name: 'تایید و درج در فیلد' }));

      await waitFor(() => {
        expect(target.value).toBe('سلام این یک متن آزمایشی است');
      });

      // Disabled / readOnly / enableVoice={false} hide voice button
      rerender(
        <ThemeProvider>
          <div>
            <Textarea aria-label="غیرفعال" disabled />
            <Textarea aria-label="فقط خواندنی" readOnly />
            <Textarea aria-label="بدون صدا" enableVoice={false} />
          </div>
        </ThemeProvider>,
      );
      expect(screen.queryByRole('button', { name: 'تایپ صوتی فارسی (آفلاین)' })).toBeNull();
    } finally {
      window.requestAnimationFrame = origRaf;
    }
  });
});

describe('Monthly & Quarterly Revenue Analysis Table & Chart', () => {
  const sampleRevenueAnalysis = {
    monthly: [
      {
        key: '1405-08',
        label: 'آبان ۱۴۰۵',
        short_label: 'آبان',
        orders_count: 8,
        paid_orders_count: 7,
        gross_revenue_rial: 80_000_000,
        refunded_rial: 5_000_000,
        revenue_rial: 75_000_000,
        avg_order_value_rial: 10_714_286,
        share_percent: 37.5,
        growth_percent: null,
      },
      {
        key: '1405-09',
        label: 'آذر ۱۴۰۵',
        short_label: 'آذر',
        orders_count: 14,
        paid_orders_count: 12,
        gross_revenue_rial: 125_000_000,
        refunded_rial: 0,
        revenue_rial: 125_000_000,
        avg_order_value_rial: 10_416_667,
        share_percent: 62.5,
        growth_percent: 66.7,
      },
    ],
    quarterly: [
      {
        key: '1405-Q2',
        label: 'تابستان ۱۴۰۵ (فصل ۲)',
        short_label: 'تابستان ۱۴۰۵',
        period_months_label: 'تیر تا شهریور',
        orders_count: 18,
        paid_orders_count: 16,
        gross_revenue_rial: 160_000_000,
        refunded_rial: 10_000_000,
        revenue_rial: 150_000_000,
        avg_order_value_rial: 9_375_000,
        share_percent: 40,
        growth_percent: null,
      },
      {
        key: '1405-Q3',
        label: 'پاییز ۱۴۰۵ (فصل ۳)',
        short_label: 'پاییز ۱۴۰۵',
        period_months_label: 'مهر تا آذر',
        orders_count: 25,
        paid_orders_count: 22,
        gross_revenue_rial: 230_000_000,
        refunded_rial: 5_000_000,
        revenue_rial: 225_000_000,
        avg_order_value_rial: 10_227_273,
        share_percent: 60,
        growth_percent: 50,
      },
    ],
  };

  function mockRevAuth() {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر فروشگاه',
        email: 'admin@novashop.ir',
        roles: ['owner'],
        permissions: ['dashboard.view', 'reports.view', 'orders.view'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });
  }

  it('renders quarterly/monthly chart and sortable table on DashboardPage and ReportsPage with quarter selector', async () => {
    mockRevAuth();
    const fetchedUrls: string[] = [];

    vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url) => {
      fetchedUrls.push(url);
      if (url.startsWith('/api/v1/admin/reports/dashboard')) {
        return {
          data: {
            kpis: {
              today_revenue_rial: 10_000_000,
              week_revenue_rial: 50_000_000,
              month_revenue_rial: 125_000_000,
              awaiting_processing_count: 2,
              low_stock_count: 1,
              new_customers_30d: 5,
            },
            monthly_sales: [],
            revenue_analysis: sampleRevenueAnalysis,
            recent_orders: [],
            pending_comments: [],
          },
        } as never;
      }
      if (url.startsWith('/api/v1/admin/reports/sales')) {
        return {
          data: {
            timeseries: [],
            revenue_analysis: sampleRevenueAnalysis,
            status_counts: [{ status: 'completed', count: 22 }],
            top_products: [],
            top_customers: [],
            coupon_usage: [],
          },
        } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('تحلیل درآمد ماهانه و فصلی')).toBeTruthy();
    expect(screen.getByText('تابستان ۱۴۰۵ (فصل ۲)')).toBeTruthy();
    expect(screen.getByText('پاییز ۱۴۰۵ (فصل ۳)')).toBeTruthy();
    expect(screen.getByText('جمع کل / میانگین')).toBeTruthy();
    expect(screen.getByText('+۵۰٪')).toBeTruthy();

    // Switch to monthly view and verify monthly rows
    fireEvent.click(screen.getByRole('button', { name: 'ماهانه' }));
    expect(screen.getByText('آبان ۱۴۰۵')).toBeTruthy();
    expect(screen.getByText('آذر ۱۴۰۵')).toBeTruthy();
    expect(screen.getByText('+۶۶.۷٪')).toBeTruthy();

    // Switch chart styles
    fireEvent.click(screen.getByRole('button', { name: 'مساحتی' }));
    expect(screen.getByRole('button', { name: 'مساحتی' }).getAttribute('aria-pressed')).toBe('true');

    // Sort table by net revenue descending
    fireEvent.click(screen.getByRole('button', { name: 'درآمد خالص' }));
    const tbodyRows = screen.getByRole('table', { name: 'جدول تحلیل درآمد ماهانه' }).querySelectorAll('tbody tr');
    expect(tbodyRows[0].textContent).toContain('آذر ۱۴۰۵');

    unmount();

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <ReportsPage />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('تحلیل درآمد ماهانه و فصلی')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'جدول تحلیل درآمد فصلی' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('بازه تفکیک نمودار'), { target: { value: 'quarter' } });
    await waitFor(() => {
      expect(fetchedUrls).toContain('/api/v1/admin/reports/sales?group_by=quarter&calendar=jalali&preset=this_year');
    });
    expect(await screen.findByText('تحلیل فروش فصلی (تقویم جلالی)')).toBeTruthy();
  });
});

describe('Real-time Audio & Visual Corner Notifications', () => {
  class NotificationMockEventSource {
    static instances: NotificationMockEventSource[] = [];
    url: string;
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private listeners = new Map<string, Array<(e: MessageEvent) => void>>();
    closed = false;

    constructor(url: string) {
      this.url = url;
      NotificationMockEventSource.instances.push(this);
    }

    addEventListener(name: string, fn: (e: MessageEvent) => void) {
      const list = this.listeners.get(name) ?? [];
      list.push(fn);
      this.listeners.set(name, list);
    }

    removeEventListener(name: string, fn: (e: MessageEvent) => void) {
      const list = this.listeners.get(name) ?? [];
      this.listeners.set(
        name,
        list.filter((item) => item !== fn),
      );
    }

    emit(name: string, data: unknown) {
      const ev = { data: JSON.stringify(data) } as MessageEvent;
      for (const fn of this.listeners.get(name) ?? []) {
        fn(ev);
      }
    }

    close() {
      this.closed = true;
    }
  }

  function installMockAudioContext() {
    const oscillators: Array<{ freq: number; type: string }> = [];
    class FakeAudioContext {
      state: AudioContextState = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn(async () => undefined);
      createOscillator() {
        const osc = {
          type: 'sine',
          frequency: {
            setValueAtTime: vi.fn((freq: number) => {
              oscillators.push({ freq, type: osc.type });
            }),
          },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        return osc;
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        };
      }
    }
    const orig = (window as unknown as { AudioContext?: unknown }).AudioContext;
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
    resetNotificationAudioForTests();
    return {
      oscillators,
      restore: () => {
        (window as unknown as { AudioContext?: unknown }).AudioContext = orig;
        resetNotificationAudioForTests();
      },
    };
  }

  beforeEach(() => {
    window.localStorage.clear();
    NotificationMockEventSource.instances = [];
  });

  it('persists sound alert preference and synthesizes distinct Web Audio chimes for orders and comments', () => {
    const audio = installMockAudioContext();
    try {
      expect(isSoundAlertsEnabled()).toBe(true);
      expect(playNotificationChime('order_created')).toBe(true);
      expect(audio.oscillators.length).toBe(3);

      expect(playNotificationChime('comment_created')).toBe(true);
      expect(audio.oscillators.length).toBe(5);

      setSoundAlertsEnabled(false);
      expect(isSoundAlertsEnabled()).toBe(false);
      expect(playNotificationChime('order_created')).toBe(false);
      expect(audio.oscillators.length).toBe(5);

      // Force option plays preview even when muted
      expect(playNotificationChime('order_created', { force: true })).toBe(true);
      expect(audio.oscillators.length).toBe(8);
    } finally {
      audio.restore();
    }
  });

  it('silently seeds init notifications, alerts on live order & comment events, deduplicates IDs, supports mute & dismiss', async () => {
    const audio = installMockAudioContext();
    const origEventSource = globalThis.EventSource;
    globalThis.EventSource = NotificationMockEventSource as unknown as typeof EventSource;

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر فروشگاه',
        email: 'admin@novashop.ir',
        roles: ['owner'],
        permissions: ['dashboard.view', 'orders.view', 'blog.comments_moderate'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });

    try {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <LiveNotificationsProvider>
              <header>
                <NotificationHeaderControls />
              </header>
            </LiveNotificationsProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      expect(NotificationMockEventSource.instances.length).toBe(1);
      const es = NotificationMockEventSource.instances[0];
      expect(es.url).toBe('/api/v1/admin/notifications/stream');

      // 1) Init event seeds history silently (no corner alert popup, no chime, no unread badge)
      es.emit('init', {
        notifications: [
          {
            id: 'ntf_init_1',
            type: 'order_created',
            title: 'سفارش قدیمی ORD-001',
            message: 'سفارش قبلی',
            href: '/orders/ord_old',
            created_at: '2026-12-28T10:00:00.000Z',
            order_id: 'ord_old',
            order_number: 'ORD-001',
            customer_name: 'کاربر قدیم',
            total_rial: 5_000_000,
            item_count: 1,
          },
        ],
      });
      expect(screen.queryByRole('status')).toBeNull();
      expect(audio.oscillators.length).toBe(0);

      // 2) Live order_created triggers corner popup + sound chime + unread badge
      es.emit('notification', {
        id: 'ntf_order_1',
        type: 'order_created',
        title: 'سفارش جدید ORD-105',
        message: 'مریم رضایی یک سفارش جدید ثبت کرد.',
        href: '/orders/ord_105',
        created_at: '2026-12-29T10:00:00.000Z',
        order_id: 'ord_105',
        order_number: 'ORD-105',
        customer_name: 'مریم رضایی',
        total_rial: 12_000_000,
        item_count: 2,
      });

      expect(await screen.findByText('سفارش جدید ORD-105')).toBeTruthy();
      expect(screen.getByText('مشاهده سفارش')).toBeTruthy();
      expect(audio.oscillators.length).toBe(3);
      expect(screen.getByLabelText('۱ اعلان خوانده‌نشده')).toBeTruthy();

      // 3) Duplicate ID is ignored (idempotent)
      es.emit('notification', {
        id: 'ntf_order_1',
        type: 'order_created',
        title: 'سفارش جدید ORD-105',
        message: 'مریم رضایی یک سفارش جدید ثبت کرد.',
        href: '/orders/ord_105',
        created_at: '2026-12-29T10:00:00.000Z',
        order_id: 'ord_105',
        order_number: 'ORD-105',
        customer_name: 'مریم رضایی',
        total_rial: 12_000_000,
        item_count: 2,
      });
      expect(audio.oscillators.length).toBe(3);
      expect(screen.getByLabelText('۱ اعلان خوانده‌نشده')).toBeTruthy();

      // 4) Toggle mute -> persists 'off' and suppresses chime for incoming blog comment
      fireEvent.click(screen.getByRole('button', { name: 'قطع صدای اعلان‌ها' }));
      expect(window.localStorage.getItem('novashop_sound_alerts')).toBe('off');

      es.emit('notification', {
        id: 'ntf_cmt_1',
        type: 'comment_created',
        title: 'دیدگاه جدید وبلاگ',
        message: 'علی محمدی روی «راهنمای خرید» دیدگاه ثبت کرد.',
        href: '/blog/comments',
        created_at: '2026-12-29T10:02:00.000Z',
        comment_id: 'cmt_1',
        post_id: 'post_1',
        post_title: 'راهنمای خرید',
        author_name: 'علی محمدی',
        body_preview: 'خیلی عالی بود',
      });

      expect(await screen.findByText('دیدگاه جدید وبلاگ')).toBeTruthy();
      expect(screen.getByText('مدیریت دیدگاه‌ها')).toBeTruthy();
      expect(screen.getByLabelText('۲ اعلان خوانده‌نشده')).toBeTruthy();
      expect(audio.oscillators.length).toBe(3);

      // 5) Dismiss removes corner alert card
      const dismissButtons = screen.getAllByRole('button', { name: 'بستن اعلان' });
      fireEvent.click(dismissButtons[0]);
      expect(screen.queryByText('دیدگاه جدید وبلاگ')).toBeNull();

      // 6) Opening bell menu marks all read and shows seeded + live history
      fireEvent.click(screen.getByRole('button', { name: 'اعلان‌های زنده' }));
      expect(screen.queryByLabelText(/اعلان خوانده‌نشده/)).toBeNull();
      expect(await screen.findByText('سفارش قدیمی ORD-001')).toBeTruthy();
      expect(screen.getByText('تست صدا')).toBeTruthy();
    } finally {
      globalThis.EventSource = origEventSource;
      audio.restore();
    }
  });
});

describe('Editing Blog Taxonomies & Store Categories', () => {
  function mockManagerAuth() {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      loading: false,
      installed: true,
      user: {
        id: 'usr_1',
        full_name: 'مدیر فروشگاه',
        email: 'admin@novashop.ir',
        roles: ['owner'],
        permissions: ['blog.view', 'blog.taxonomy_manage', 'products.view', 'categories.manage'],
      },
      settings: {
        store_name: 'فروشگاه نواشاپ',
        currency_display: 'toman',
        persian_digits: true,
        timezone: 'Asia/Tehran',
        allow_guest_comments: true,
        prices_include_tax: true,
        seo_title: 'فروشگاه نواشاپ',
        seo_description: '',
      },
      hasPermission: () => true,
      hasAnyPermission: () => true,
      refreshSession: async () => undefined,
      setSessionFromLogin: () => undefined,
      logout: async () => undefined,
    });
  }

  it('edits blog category and blog tag via modals on BlogTaxonomiesPage', async () => {
    mockManagerAuth();
    let cats = [{ id: 'bcat_1', name: 'راهنمای خرید', slug: 'buying-guide', description: 'توضیح قبلی' }];
    let tags = [{ id: 'btag_1', name: 'سرامیک', slug: 'ceramic' }];

    const fetchSpy = vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (url === '/api/v1/admin/blog/categories' && !init?.method) {
        return { data: cats } as never;
      }
      if (url === '/api/v1/admin/blog/tags' && !init?.method) {
        return { data: tags } as never;
      }
      if (url === '/api/v1/admin/blog/categories/bcat_1' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        cats = [{ id: 'bcat_1', name: body.name, slug: body.slug, description: body.description }];
        return { data: cats[0] } as never;
      }
      if (url === '/api/v1/admin/blog/tags/btag_1' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        tags = [{ id: 'btag_1', name: body.name, slug: body.slug }];
        return { data: tags[0] } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <ToastProvider>
            <BlogTaxonomiesPage />
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    // Edit blog category
    fireEvent.click(await screen.findByRole('button', { name: 'ویرایش دسته‌بندی راهنمای خرید' }));
    expect(await screen.findByText('ویرایش دسته‌بندی وبلاگ')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('راهنمای خرید'), { target: { value: 'راهنمای تخصصی' } });
    fireEvent.change(screen.getByDisplayValue('buying-guide'), { target: { value: 'pro-guide' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/admin/blog/categories/bcat_1',
        expect.objectContaining({ method: 'PUT' }),
      );
    });
    expect(await screen.findByText('راهنمای تخصصی')).toBeTruthy();

    // Edit blog tag
    fireEvent.click(screen.getByRole('button', { name: 'ویرایش برچسب سرامیک' }));
    expect(await screen.findByText('ویرایش برچسب وبلاگ')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('سرامیک'), { target: { value: 'سفال' } });
    fireEvent.change(screen.getByDisplayValue('ceramic'), { target: { value: 'pottery' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/admin/blog/tags/btag_1',
        expect.objectContaining({ method: 'PUT' }),
      );
    });
    expect(await screen.findByText(/#سفال/)).toBeTruthy();
  });

  it('edits store category on CategoriesPage and prevents choosing self or descendants as parent', async () => {
    mockManagerAuth();
    let cats = [
      {
        id: 'cat_parent',
        name: 'ظروف',
        slug: 'dishes',
        parent_id: null,
        description: 'دسته اصلی',
        image_media_id: null,
        image_url: null,
        sort_order: 1,
      },
      {
        id: 'cat_child',
        name: 'لیوان‌ها',
        slug: 'mugs',
        parent_id: 'cat_parent',
        description: '',
        image_media_id: null,
        image_url: null,
        sort_order: 2,
      },
      {
        id: 'cat_other',
        name: 'دکوراسیون',
        slug: 'decor',
        parent_id: null,
        description: '',
        image_media_id: null,
        image_url: null,
        sort_order: 3,
      },
    ];

    const fetchSpy = vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (url === '/api/v1/admin/categories' && !init?.method) {
        return { data: cats } as never;
      }
      if (url === '/api/v1/admin/categories/cat_parent' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        cats = cats.map((c) => (c.id === 'cat_parent' ? { ...c, ...body } : c));
        return { data: cats[0] } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <ToastProvider>
            <CategoriesPage />
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'ویرایش دسته‌بندی ظروف' }));
    expect(await screen.findByText('ویرایش دسته‌بندی فروشگاه')).toBeTruthy();

    // Parent dropdown in edit modal must only allow 'دکوراسیون', not self ('ظروف') or child ('لیوان‌ها')
    const selects = screen.getAllByRole('combobox');
    const modalSelect = selects[selects.length - 1];
    const optionLabels = Array.from(modalSelect.querySelectorAll('option')).map((o) => o.textContent);
    expect(optionLabels).toContain('دکوراسیون');
    expect(optionLabels).not.toContain('ظروف');
    expect(optionLabels).not.toContain('لیوان‌ها');

    fireEvent.change(screen.getByDisplayValue('ظروف'), { target: { value: 'ظروف دست‌ساز' } });
    fireEvent.change(screen.getByDisplayValue('dishes'), { target: { value: 'handmade-dishes' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/admin/categories/cat_parent',
        expect.objectContaining({ method: 'PUT' }),
      );
    });
    expect((await screen.findAllByText('ظروف دست‌ساز')).length).toBeGreaterThanOrEqual(1);
  });
});

describe('InventoryPage Redesign & Ledger Filtering', () => {
  it('renders KPI quick-filters, searches/filters stock items, jumps to filtered ledger, and submits preset stock adjustment', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: { id: 'u_owner', name: 'مدیر', email: 'owner@example.com', role: 'owner' },
      permissions: ['inventory.view', 'inventory.adjust', 'products.view'],
      settings: {
        store_name: 'فروشگاه تست',
        store_tagline: '',
        currency_display: 'toman',
        persian_digits: true,
        free_shipping_threshold_rial: 0,
        flat_shipping_rial: 0,
        low_stock_threshold_default: 5,
      },
      loading: false,
      hasPermission: (p: string) => ['inventory.view', 'inventory.adjust', 'products.view'].includes(p),
      refreshAuth: async () => {},
      logout: async () => {},
    } as never);

    const stockItems = [
      {
        product_id: 'prod_1',
        variation_id: null,
        name: 'گلدانی سفالی',
        sku: 'VASE-01',
        manage_stock: 1,
        stock_qty: 18,
        low_stock_threshold: 5,
      },
      {
        product_id: 'prod_2',
        variation_id: 'var_2',
        name: 'لیوان سرامیکی',
        sku: 'MUG-BLUE',
        attributes_json: JSON.stringify({ color: 'آبی لاجوردی' }),
        manage_stock: 1,
        stock_qty: 3,
        low_stock_threshold: 5,
      },
      {
        product_id: 'prod_3',
        variation_id: null,
        name: 'بشقاب لعابی',
        sku: 'PLATE-00',
        manage_stock: 1,
        stock_qty: 0,
        low_stock_threshold: 4,
      },
    ];

    const movementCalls: string[] = [];
    const fetchSpy = vi.spyOn(apiModule, 'apiFetch').mockImplementation(async (url, init) => {
      if (url === '/api/v1/admin/inventory?low_stock=false' && !init?.method) {
        return { data: stockItems } as never;
      }
      if (url.startsWith('/api/v1/admin/inventory/movements?')) {
        movementCalls.push(url);
        const rows = url.includes('direction=in')
          ? [
              {
                id: 'mov_1',
                product_id: 'prod_2',
                product_name: 'لیوان سرامیکی',
                variation_sku: 'MUG-BLUE',
                delta: 5,
                before_qty: 1,
                after_qty: 6,
                reason: 'ورود موجودی جدید',
                actor_type: 'staff',
                created_at: '2026-01-10T10:00:00.000Z',
              },
            ]
          : [
              {
                id: 'mov_1',
                product_id: 'prod_2',
                product_name: 'لیوان سرامیکی',
                variation_sku: 'MUG-BLUE',
                delta: 5,
                before_qty: 1,
                after_qty: 6,
                reason: 'ورود موجودی جدید',
                actor_type: 'staff',
                created_at: '2026-01-10T10:00:00.000Z',
              },
              {
                id: 'mov_2',
                product_id: 'prod_2',
                product_name: 'لیوان سرامیکی',
                variation_sku: 'MUG-BLUE',
                delta: -3,
                before_qty: 6,
                after_qty: 3,
                reason: 'رزرو برای سفارش',
                actor_type: 'customer',
                created_at: '2026-01-11T10:00:00.000Z',
              },
            ];
        return {
          data: rows,
          meta: { page: 1, limit: 15, total: rows.length, total_pages: 1 },
        } as never;
      }
      if (url === '/api/v1/admin/inventory/adjust' && init?.method === 'POST') {
        return { data: { id: 'inv_new' } } as never;
      }
      throw new Error(`Unexpected apiFetch: ${url}`);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <ThemeProvider>
            <ToastProvider>
              <InventoryPage />
            </ToastProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    // Wait for stock table
    expect(await screen.findByText('گلدانی سفالی')).toBeTruthy();
    expect(screen.getByText('آبی لاجوردی')).toBeTruthy();
    expect(screen.getByText('بشقاب لعابی')).toBeTruthy();
    expect(screen.getByText(/مجموع واحدها:/)).toBeTruthy();

    // Filter by search (SKU)
    const searchInput = screen.getByLabelText('جستجو در موجودی انبار');
    fireEvent.change(searchInput, { target: { value: 'MUG-BLUE' } });
    expect(screen.queryByText('گلدانی سفالی')).toBeNull();
    expect(screen.getByText('لیوان سرامیکی')).toBeTruthy();
    fireEvent.change(searchInput, { target: { value: '' } });

    // Filter via KPI card: کم‌موجودی (هشدار)
    fireEvent.click(screen.getByRole('button', { name: /کم‌موجودی \(هشدار\)/ }));
    expect(screen.getByText('لیوان سرامیکی')).toBeTruthy();
    expect(screen.queryByText('گلدانی سفالی')).toBeNull();
    expect(screen.queryByText('بشقاب لعابی')).toBeNull();

    // Open adjust modal, pick preset +5, check live preview (3 -> 8), pick quick reason, submit
    fireEvent.click(screen.getByRole('button', { name: 'تعدیل موجودی لیوان سرامیکی' }));
    expect(await screen.findByText(/تعدیل موجودی: لیوان سرامیکی/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+۵' }));
    expect(screen.getByText('۸ عدد')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'شمارش انبارگردانی' }));
    fireEvent.click(screen.getByRole('button', { name: 'ثبت تغییر موجودی' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/admin/inventory/adjust',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            product_id: 'prod_2',
            variation_id: 'var_2',
            delta: 5,
            reason: 'شمارش انبارگردانی',
          }),
        }),
      );
    });

    // Jump directly to ledger filtered by this product
    fireEvent.click(screen.getByRole('button', { name: 'گردش کالا لیوان سرامیکی' }));
    expect(await screen.findByText('فیلتر کالا: لیوان سرامیکی')).toBeTruthy();
    expect(movementCalls.some((u) => u.includes('product_id=prod_2'))).toBe(true);

    // Filter ledger direction to 'in'
    fireEvent.click(screen.getByRole('button', { name: 'ورود (+)' }));
    await waitFor(() => {
      expect(movementCalls.some((u) => u.includes('product_id=prod_2') && u.includes('direction=in'))).toBe(true);
    });
  });
});







