/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection
 * on untrusted string values starting with =, +, -, @, tab, or carriage return.
 */
export function escapeCsvCell(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? `"${value}"` : '""';
  }
  const raw = String(value ?? '').replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}
