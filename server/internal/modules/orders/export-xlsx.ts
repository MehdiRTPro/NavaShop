import ExcelJS from 'exceljs';
import type { OrderItemRow, OrderRow, OrderStatus } from './module.ts';

export type OrderExportRow = OrderRow & {
  customer_name: string;
  customer_email: string;
  items_count: number;
};

export type OrderItemExportRow = OrderItemRow & {
  order_number: string;
  order_status: OrderStatus;
  order_created_at: string;
  shipping_method_title: string;
  customer_name: string;
};

const FONT_NAME = 'Tahoma';
const HEADER_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F766E' },
};
const SECTION_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF115E59' },
};
const ZEBRA_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};
const TOTALS_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF0FDFA' },
};
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};
const TOTALS_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: 'FF0F766E' } },
  left: { style: 'thin', color: { argb: 'FF99F6E4' } },
  bottom: { style: 'double', color: { argb: 'FF0F766E' } },
  right: { style: 'thin', color: { argb: 'FF99F6E4' } },
};

/**
 * Neutralizes spreadsheet formula injection on untrusted text values starting with
 * =, +, -, @, tab, or carriage return, and normalizes embedded newlines.
 */
function safeText(value: unknown): string {
  const raw = String(value ?? '').replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}

function safeNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatAttributes(jsonStr: string): string {
  try {
    const parsed = JSON.parse(jsonStr || '{}') as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
    return Object.entries(parsed)
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
      .map(([k, v]) => `${safeText(k)}: ${safeText(v)}`)
      .join(' | ');
  } catch {
    return '';
  }
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.height = 28;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0D5C56' } },
      left: { style: 'thin', color: { argb: 'FF14B8A6' } },
      bottom: { style: 'medium', color: { argb: 'FF0D5C56' } },
      right: { style: 'thin', color: { argb: 'FF14B8A6' } },
    };
  });
}

function configurePrintSheet(sheet: ExcelJS.Worksheet): void {
  sheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.3,
      right: 0.3,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  };
}

export interface BuildOrdersXlsxOptions {
  orders: OrderExportRow[];
  items: OrderItemExportRow[];
  statusLabels: Record<OrderStatus, string>;
  formatJalali: (iso: string) => string;
  generatedAtIso: string;
  filterStatus?: OrderStatus;
  filterSearch?: string;
}

export async function buildOrdersReportXlsx(opts: BuildOrdersXlsxOptions): Promise<Buffer> {
  const { orders, items, statusLabels, formatJalali, generatedAtIso, filterStatus, filterSearch } = opts;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Store Admin Panel';
  workbook.created = new Date(generatedAtIso);
  workbook.modified = new Date(generatedAtIso);

  // =========================================================================
  // Sheet 1: سفارشات (Orders Summary List)
  // =========================================================================
  const ordersSheet = workbook.addWorksheet('سفارشات', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
  });
  configurePrintSheet(ordersSheet);

  ordersSheet.columns = [
    { header: 'ردیف', key: 'rowNum', width: 7 },
    { header: 'شماره سفارش', key: 'orderNumber', width: 19 },
    { header: 'مشتری', key: 'customerName', width: 22 },
    { header: 'ایمیل', key: 'customerEmail', width: 26 },
    { header: 'تعداد اقلام', key: 'itemsCount', width: 13 },
    { header: 'وضعیت', key: 'status', width: 17 },
    { header: 'جمع اقلام (ریال)', key: 'subtotal', width: 18 },
    { header: 'تخفیف (ریال)', key: 'discount', width: 16 },
    { header: 'ارسال (ریال)', key: 'shipping', width: 16 },
    { header: 'مالیات (ریال)', key: 'tax', width: 16 },
    { header: 'مبلغ کل (ریال)', key: 'total', width: 18 },
    { header: 'بازپرداخت (ریال)', key: 'refunded', width: 17 },
    { header: 'خالص سفارش (ریال)', key: 'net', width: 18 },
    { header: 'کد تخفیف', key: 'coupon', width: 14 },
    { header: 'روش ارسال', key: 'shippingMethod', width: 20 },
    { header: 'تاریخ ثبت (شمسی)', key: 'createdJalali', width: 20 },
    { header: 'تاریخ ثبت (UTC)', key: 'createdUtc', width: 24 },
  ];

  styleHeaderRow(ordersSheet.getRow(1));
  ordersSheet.autoFilter = 'A1:Q1';

  let sumItems = 0;
  let sumSubtotal = 0;
  let sumDiscount = 0;
  let sumShipping = 0;
  let sumTax = 0;
  let sumTotal = 0;
  let sumRefunded = 0;
  let sumNet = 0;

  orders.forEach((o, idx) => {
    const itemsCount = safeNumber(o.items_count);
    const subtotal = safeNumber(o.subtotal_rial);
    const discount = safeNumber(o.discount_rial);
    const shipping = safeNumber(o.shipping_rial);
    const tax = safeNumber(o.tax_rial);
    const total = safeNumber(o.total_rial);
    const refunded = safeNumber(o.refunded_rial);
    const net = total - refunded;

    sumItems += itemsCount;
    sumSubtotal += subtotal;
    sumDiscount += discount;
    sumShipping += shipping;
    sumTax += tax;
    sumTotal += total;
    sumRefunded += refunded;
    sumNet += net;

    const row = ordersSheet.addRow({
      rowNum: idx + 1,
      orderNumber: safeText(o.order_number),
      customerName: safeText(o.customer_name),
      customerEmail: safeText(o.customer_email),
      itemsCount,
      status: safeText(statusLabels[o.status] || o.status),
      subtotal,
      discount,
      shipping,
      tax,
      total,
      refunded,
      net,
      coupon: safeText(o.coupon_code || ''),
      shippingMethod: safeText(o.shipping_method_title || ''),
      createdJalali: safeText(formatJalali(o.created_at)),
      createdUtc: safeText(o.created_at),
    });
    row.height = 22;

    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 9.5, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;

      if (colNum === 1 || colNum === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (colNum >= 7 && colNum <= 13) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.numFmt = '#,##0';
      } else if (colNum === 2 || colNum === 6 || colNum === 14 || colNum === 16 || colNum === 17) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    });
  });

  if (orders.length > 0) {
    const lastDataRow = orders.length + 1;
    const totalRow = ordersSheet.addRow({
      rowNum: '',
      orderNumber: 'جمع کل',
      customerName: `${orders.length} سفارش`,
      customerEmail: '',
      itemsCount: { formula: `SUM(E2:E${lastDataRow})`, result: sumItems },
      status: '',
      subtotal: { formula: `SUM(G2:G${lastDataRow})`, result: sumSubtotal },
      discount: { formula: `SUM(H2:H${lastDataRow})`, result: sumDiscount },
      shipping: { formula: `SUM(I2:I${lastDataRow})`, result: sumShipping },
      tax: { formula: `SUM(J2:J${lastDataRow})`, result: sumTax },
      total: { formula: `SUM(K2:K${lastDataRow})`, result: sumTotal },
      refunded: { formula: `SUM(L2:L${lastDataRow})`, result: sumRefunded },
      net: { formula: `SUM(M2:M${lastDataRow})`, result: sumNet },
      coupon: '',
      shippingMethod: '',
      createdJalali: '',
      createdUtc: '',
    });
    totalRow.height = 25;
    totalRow.eachCell((cell, colNum) => {
      cell.fill = TOTALS_FILL;
      cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.border = TOTALS_BORDER;
      if (colNum === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (colNum >= 7 && colNum <= 13) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.numFmt = '#,##0';
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  }

  // =========================================================================
  // Sheet 2: اقلام فاکتورها (Invoice Line Items)
  // =========================================================================
  const itemsSheet = workbook.addWorksheet('اقلام فاکتورها', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
  });
  configurePrintSheet(itemsSheet);

  itemsSheet.columns = [
    { header: 'ردیف', key: 'rowNum', width: 7 },
    { header: 'شماره سفارش', key: 'orderNumber', width: 19 },
    { header: 'تاریخ ثبت (شمسی)', key: 'createdJalali', width: 20 },
    { header: 'وضعیت سفارش', key: 'orderStatus', width: 17 },
    { header: 'مشتری', key: 'customerName', width: 22 },
    { header: 'نام کالا', key: 'productName', width: 28 },
    { header: 'کد کالا (SKU)', key: 'sku', width: 18 },
    { header: 'ویژگی‌ها', key: 'attributes', width: 22 },
    { header: 'تعداد', key: 'qty', width: 10 },
    { header: 'قیمت واحد (ریال)', key: 'unitPrice', width: 18 },
    { header: 'مالیات (ریال)', key: 'taxAmount', width: 16 },
    { header: 'جمع ردیف (ریال)', key: 'lineTotal', width: 18 },
    { header: 'روش ارسال', key: 'shippingMethod', width: 20 },
  ];

  styleHeaderRow(itemsSheet.getRow(1));
  itemsSheet.autoFilter = 'A1:M1';

  let itemQtySum = 0;
  let itemTaxSum = 0;
  let itemLineTotalSum = 0;

  items.forEach((it, idx) => {
    const qty = safeNumber(it.qty);
    const unitPrice = safeNumber(it.unit_price_rial);
    const taxAmount = safeNumber(it.tax_amount_rial);
    const lineTotal = safeNumber(it.line_total_rial);

    itemQtySum += qty;
    itemTaxSum += taxAmount;
    itemLineTotalSum += lineTotal;

    const row = itemsSheet.addRow({
      rowNum: idx + 1,
      orderNumber: safeText(it.order_number),
      createdJalali: safeText(formatJalali(it.order_created_at)),
      orderStatus: safeText(statusLabels[it.order_status] || it.order_status),
      customerName: safeText(it.customer_name),
      productName: safeText(it.product_name),
      sku: safeText(it.sku),
      attributes: formatAttributes(it.attributes_json),
      qty,
      unitPrice,
      taxAmount,
      lineTotal,
      shippingMethod: safeText(it.shipping_method_title || ''),
    });
    row.height = 22;

    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 9.5, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;

      if (colNum === 1 || colNum === 9) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (colNum >= 10 && colNum <= 12) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.numFmt = '#,##0';
      } else if (colNum === 2 || colNum === 3 || colNum === 4 || colNum === 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    });
  });

  if (items.length > 0) {
    const lastItemRow = items.length + 1;
    const totalItemRow = itemsSheet.addRow({
      rowNum: '',
      orderNumber: 'جمع کل اقلام',
      createdJalali: '',
      orderStatus: '',
      customerName: `${items.length} ردیف کالا`,
      productName: '',
      sku: '',
      attributes: '',
      qty: { formula: `SUM(I2:I${lastItemRow})`, result: itemQtySum },
      unitPrice: '',
      taxAmount: { formula: `SUM(K2:K${lastItemRow})`, result: itemTaxSum },
      lineTotal: { formula: `SUM(L2:L${lastItemRow})`, result: itemLineTotalSum },
      shippingMethod: '',
    });
    totalItemRow.height = 25;
    totalItemRow.eachCell((cell, colNum) => {
      cell.fill = TOTALS_FILL;
      cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.border = TOTALS_BORDER;
      if (colNum === 9) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (colNum === 11 || colNum === 12) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.numFmt = '#,##0';
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  }

  // =========================================================================
  // Sheet 3: خلاصه مالی (Financial Summary & Status Breakdown)
  // =========================================================================
  const summarySheet = workbook.addWorksheet('خلاصه مالی', {
    views: [{ rightToLeft: true }],
  });
  configurePrintSheet(summarySheet);

  summarySheet.columns = [
    { width: 28 },
    { width: 22 },
    { width: 22 },
    { width: 20 },
    { width: 22 },
    { width: 16 },
  ];

  summarySheet.mergeCells('A1:F1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = 'گزارش خلاصه مالی و وضعیت سفارشات فروشگاه';
  titleCell.fill = HEADER_FILL;
  titleCell.font = { name: FONT_NAME, size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  summarySheet.getRow(1).height = 34;

  const metaRows: [string, string][] = [
    ['تاریخ تولید گزارش (شمسی)', safeText(formatJalali(generatedAtIso))],
    ['فیلتر وضعیت سفارش', filterStatus ? safeText(statusLabels[filterStatus] || filterStatus) : 'همه وضعیت‌ها'],
    ['عبارت جستجو', filterSearch ? safeText(filterSearch) : 'ندارد'],
  ];
  metaRows.forEach(([label, val]) => {
    const r = summarySheet.addRow([label, val]);
    r.height = 22;
    summarySheet.mergeCells(r.number, 2, r.number, 6);
    r.getCell(1).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF334155' } };
    r.getCell(1).fill = ZEBRA_FILL;
    r.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };
    r.getCell(2).font = { name: FONT_NAME, size: 10, color: { argb: 'FF0F172A' } };
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
    for (let c = 1; c <= 6; c++) {
      r.getCell(c).border = THIN_BORDER;
    }
  });

  summarySheet.addRow([]);

  const kpiTitleRow = summarySheet.addRow(['شاخص مالی', 'مقدار']);
  summarySheet.mergeCells(kpiTitleRow.number, 2, kpiTitleRow.number, 3);
  kpiTitleRow.height = 26;
  for (let c = 1; c <= 3; c++) {
    const cell = kpiTitleRow.getCell(c);
    cell.fill = SECTION_FILL;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  }

  const avgOrderValue = orders.length > 0 ? Math.round(sumTotal / orders.length) : 0;
  const kpiRows: [string, number, boolean][] = [
    ['تعداد کل سفارشات', orders.length, false],
    ['تعداد کل اقلام فروخته‌شده', sumItems, false],
    ['جمع اقلام قبل از تخفیف (ریال)', sumSubtotal, true],
    ['مجموع تخفیف‌ها (ریال)', sumDiscount, true],
    ['مجموع هزینه ارسال (ریال)', sumShipping, true],
    ['مجموع مالیات (ریال)', sumTax, true],
    ['مبلغ کل فاکتورها (ریال)', sumTotal, true],
    ['مجموع بازپرداخت‌ها (ریال)', sumRefunded, true],
    ['خالص درآمد (کل منهای بازپرداخت) (ریال)', sumNet, true],
    ['میانگین مبلغ هر سفارش (ریال)', avgOrderValue, true],
  ];

  kpiRows.forEach(([label, value, highlight], idx) => {
    const r = summarySheet.addRow([label, value]);
    summarySheet.mergeCells(r.number, 2, r.number, 3);
    r.height = 22;
    const isNetRow = label.startsWith('خالص درآمد');
    r.getCell(1).font = { name: FONT_NAME, size: 9.5, bold: isNetRow, color: { argb: 'FF0F172A' } };
    r.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };
    r.getCell(2).font = { name: FONT_NAME, size: 10, bold: isNetRow || highlight, color: { argb: isNetRow ? 'FF0F766E' : 'FF0F172A' } };
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
    r.getCell(2).numFmt = '#,##0';
    for (let c = 1; c <= 3; c++) {
      r.getCell(c).border = isNetRow ? TOTALS_BORDER : THIN_BORDER;
      if (isNetRow) r.getCell(c).fill = TOTALS_FILL;
      else if (idx % 2 === 1) r.getCell(c).fill = ZEBRA_FILL;
    }
  });

  summarySheet.addRow([]);

  const statusHeaderRow = summarySheet.addRow([
    'وضعیت سفارش',
    'تعداد سفارش',
    'جمع کل (ریال)',
    'بازپرداخت (ریال)',
    'خالص (ریال)',
    'سهم از تعداد',
  ]);
  statusHeaderRow.height = 26;
  statusHeaderRow.eachCell((cell) => {
    cell.fill = SECTION_FILL;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  });

  const statusMap = new Map<OrderStatus, { count: number; total: number; refunded: number }>();
  for (const statusKey of Object.keys(statusLabels) as OrderStatus[]) {
    statusMap.set(statusKey, { count: 0, total: 0, refunded: 0 });
  }
  for (const o of orders) {
    const entry = statusMap.get(o.status) || { count: 0, total: 0, refunded: 0 };
    entry.count += 1;
    entry.total += safeNumber(o.total_rial);
    entry.refunded += safeNumber(o.refunded_rial);
    statusMap.set(o.status, entry);
  }

  let sIdx = 0;
  for (const [statusKey, agg] of statusMap.entries()) {
    const net = agg.total - agg.refunded;
    const share = orders.length > 0 ? agg.count / orders.length : 0;
    const r = summarySheet.addRow([
      statusLabels[statusKey] || statusKey,
      agg.count,
      agg.total,
      agg.refunded,
      net,
      share,
    ]);
    r.height = 22;
    r.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 9.5, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (sIdx % 2 === 1) cell.fill = ZEBRA_FILL;
      if (colNum === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (colNum >= 3 && colNum <= 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.numFmt = '#,##0';
      } else if (colNum === 6) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '0.0%';
      }
    });
    sIdx += 1;
  }

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}
