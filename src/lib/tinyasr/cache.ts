import { TINYASR_FA_ASSETS } from './types';

function canUseCacheStorage(): boolean {
  return typeof caches !== 'undefined' && typeof caches.open === 'function';
}

export function isGzipBuffer(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 2) return false;
  const header = new Uint8Array(buf, 0, 2);
  return header[0] === 0x1f && header[1] === 0x8b;
}

export async function gunzipBuffer(buf: ArrayBuffer): Promise<ArrayBuffer> {
  if (!isGzipBuffer(buf)) return buf;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('مرورگر شما از قابلیت باز کردن فایل‌های فشرده (DecompressionStream) پشتیبانی نمی‌کند.');
  }
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function isPersianModelCached(): Promise<boolean> {
  if (!canUseCacheStorage()) return false;
  try {
    const cache = await caches.open(TINYASR_FA_ASSETS.cacheName);
    const [wasmRelaxed, wasmPlain, vad, model] = await Promise.all([
      cache.match(TINYASR_FA_ASSETS.wasmRelaxedUrl),
      cache.match(TINYASR_FA_ASSETS.wasmPlainUrl),
      cache.match(TINYASR_FA_ASSETS.vadUrl),
      cache.match(TINYASR_FA_ASSETS.modelUrl),
    ]);
    return Boolean((wasmRelaxed || wasmPlain) && vad && model);
  } catch {
    return false;
  }
}

export async function clearTinyAsrCache(): Promise<boolean> {
  if (!canUseCacheStorage()) return false;
  try {
    return await caches.delete(TINYASR_FA_ASSETS.cacheName);
  } catch {
    return false;
  }
}

export async function fetchCachedAsset(
  url: string,
  expectedBytes: number,
  onProgress?: (loadedBytes: number, totalBytes: number, fromCache: boolean) => void,
): Promise<{ buffer: ArrayBuffer; fromCache: boolean }> {
  let cache: Cache | null = null;
  if (canUseCacheStorage()) {
    try {
      cache = await caches.open(TINYASR_FA_ASSETS.cacheName);
      const hit = await cache.match(url);
      if (hit) {
        const buffer = await hit.arrayBuffer();
        const size = buffer.byteLength || expectedBytes;
        onProgress?.(size, size, true);
        return { buffer, fromCache: true };
      }
    } catch {
      cache = null;
    }
  }

  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin' });
  } catch {
    throw new Error('اتصال به سرور برای دریافت فایل‌های مدل آفلاین ممکن نیست. پس از یک‌بار دریافت، بدون اینترنت کار می‌کند.');
  }

  if (!response.ok) {
    throw new Error(`دریافت فایل ${url} ناموفق بود (${response.status}).`);
  }

  const totalBytes = Number(response.headers.get('content-length')) || expectedBytes;

  let buffer: ArrayBuffer;
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    onProgress?.(0, totalBytes, false);

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(loaded, Math.max(totalBytes, loaded), false);
      }
    }

    const combined = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = combined.buffer;
  } else {
    buffer = await response.arrayBuffer();
    onProgress?.(buffer.byteLength, Math.max(totalBytes, buffer.byteLength), false);
  }

  // Persist into browser Cache Storage for 100% offline subsequent sessions
  if (cache && buffer.byteLength > 0) {
    try {
      const contentType = url.endsWith('.wasm')
        ? 'application/wasm'
        : 'application/octet-stream';
      await cache.put(
        url,
        new Response(buffer.slice(0), {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(buffer.byteLength),
          },
        }),
      );
    } catch {
      // Storage quota may be restricted (e.g., private browsing); continue in-memory gracefully
    }
  }

  return { buffer, fromCache: false };
}
