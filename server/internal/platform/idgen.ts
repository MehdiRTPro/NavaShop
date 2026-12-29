import crypto from 'node:crypto';

export function newId(prefix?: string): string {
  const raw = crypto.randomUUID().replace(/-/g, '');
  return prefix ? `${prefix}_${raw.slice(0, 20)}` : raw;
}
