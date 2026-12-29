import { fetchCachedAsset, isPersianModelCached } from './cache';
import {
  applyTinyAsrEvents,
  buildTranscriptSnapshot,
  createEmptyTranscriptState,
} from './transcript';
import {
  TINYASR_FA_ASSETS,
  type TinyAsrDownloadProgress,
  type TinyAsrEngineSnapshot,
  type TinyAsrEngineStatus,
  type TinyAsrTranscriptState,
  type TinyAsrWorkerRequest,
  type TinyAsrWorkerResponse,
} from './types';

type SnapshotListener = (snapshot: TinyAsrEngineSnapshot) => void;

export interface BrowserVoiceSupport {
  supported: boolean;
  reason?: string;
}

export function checkBrowserVoiceSupport(): BrowserVoiceSupport {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'محیط مرورگر در دسترس نیست.' };
  }
  if (typeof Worker === 'undefined') {
    return { supported: false, reason: 'مرورگر شما از Web Worker پشتیبانی نمی‌کند.' };
  }
  if (typeof WebAssembly === 'undefined') {
    return { supported: false, reason: 'مرورگر شما از WebAssembly پشتیبانی نمی‌کند.' };
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return { supported: false, reason: 'دسترسی به میکروفون در این مرورگر پشتیبانی نمی‌شود.' };
  }
  return { supported: true };
}

async function pickWasmAsset(
  onProgress?: (loaded: number, total: number, fromCache: boolean) => void,
): Promise<{ buffer: ArrayBuffer; relaxedSimd: boolean; fromCache: boolean }> {
  try {
    const relaxed = await fetchCachedAsset(
      TINYASR_FA_ASSETS.wasmRelaxedUrl,
      TINYASR_FA_ASSETS.estimatedBytes.wasm,
      onProgress,
    );
    if (typeof WebAssembly.validate === 'function' && WebAssembly.validate(relaxed.buffer)) {
      return { buffer: relaxed.buffer, relaxedSimd: true, fromCache: relaxed.fromCache };
    }
  } catch {
    // Fall back to plain SIMD128 build
  }

  const plain = await fetchCachedAsset(
    TINYASR_FA_ASSETS.wasmPlainUrl,
    TINYASR_FA_ASSETS.estimatedBytes.wasm,
    onProgress,
  );
  return { buffer: plain.buffer, relaxedSimd: false, fromCache: plain.fromCache };
}

/**
 * Dedicated browser wrapper for the offline Persian TinyASR WebAssembly pipeline.
 * Runs all WASM decoding, gzip decompression, VAD, and transcript state updates
 * inside a singleton Web Worker so the main UI thread never freezes.
 */
export class TinyAsrEngine {
  private worker: Worker | null = null;
  private status: TinyAsrEngineStatus = 'idle';
  private progress: TinyAsrDownloadProgress | null = null;
  private error: string | null = null;
  private modelCached = false;
  private ready = false;
  private relaxedSimd = false;
  private transcriptState: TinyAsrTranscriptState = createEmptyTranscriptState();

  private listeners = new Set<SnapshotListener>();
  private loadPromise: Promise<void> | null = null;
  private readyResolver: (() => void) | null = null;
  private readyRejecter: ((err: Error) => void) | null = null;
  private modelResolver: (() => void) | null = null;
  private modelRejecter: ((err: Error) => void) | null = null;
  private stopResolver: ((fullText: string) => void) | null = null;

  getSnapshot(): TinyAsrEngineSnapshot {
    return {
      status: this.status,
      progress: this.progress,
      transcript: buildTranscriptSnapshot(this.transcriptState),
      error: this.error,
      modelCached: this.modelCached,
      ready: this.ready,
      relaxedSimd: this.relaxedSimd,
    };
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private setStatus(status: TinyAsrEngineStatus, error: string | null = null): void {
    this.status = status;
    this.error = error;
    this.emit();
  }

  private setProgress(progress: TinyAsrDownloadProgress | null): void {
    this.progress = progress;
    this.emit();
  }

  private createWorker(): Worker {
    return new Worker(new URL('./tinyasr.worker.ts', import.meta.url), {
      type: 'module',
      name: 'tinyasr-persian-worker',
    });
  }

  private postToWorker(msg: TinyAsrWorkerRequest, transfer: Transferable[] = []): void {
    if (!this.worker) {
      throw new Error('کارگر پس‌زمینه تشخیص گفتار آماده نیست.');
    }
    this.worker.postMessage(msg, transfer);
  }

  private handleWorkerMessage = (ev: MessageEvent<TinyAsrWorkerResponse>): void => {
    const msg = ev.data;
    if (!msg) return;

    switch (msg.type) {
      case 'ready':
        this.readyResolver?.();
        this.readyResolver = null;
        this.readyRejecter = null;
        break;
      case 'model_loaded':
        this.modelResolver?.();
        this.modelResolver = null;
        this.modelRejecter = null;
        break;
      case 'events':
        this.transcriptState = applyTinyAsrEvents(this.transcriptState, msg.ev, Boolean(msg.reset));
        this.emit();
        break;
      case 'stopped': {
        const finalText = buildTranscriptSnapshot(this.transcriptState).fullText;
        this.setStatus(this.ready ? 'ready' : 'idle', null);
        this.stopResolver?.(finalText);
        this.stopResolver = null;
        break;
      }
      case 'error': {
        const err = new Error(msg.text || 'خطای داخلی موتور تبدیل گفتار به متن.');
        this.readyRejecter?.(err);
        this.readyRejecter = null;
        this.readyResolver = null;
        this.modelRejecter?.(err);
        this.modelRejecter = null;
        this.modelResolver = null;
        this.stopResolver?.(buildTranscriptSnapshot(this.transcriptState).fullText);
        this.stopResolver = null;
        this.setStatus('error', err.message);
        break;
      }
    }
  };

  private handleWorkerError = (ev: ErrorEvent): void => {
    const err = new Error(ev.message || 'خطای غیرمنتظره در Web Worker تشخیص گفتار.');
    this.readyRejecter?.(err);
    this.readyRejecter = null;
    this.modelRejecter?.(err);
    this.modelRejecter = null;
    this.stopResolver?.(buildTranscriptSnapshot(this.transcriptState).fullText);
    this.stopResolver = null;
    this.setStatus('error', err.message);
  };

  async ensureReady(): Promise<void> {
    if (this.ready && this.worker) return;
    if (this.loadPromise) return this.loadPromise;

    const support = checkBrowserVoiceSupport();
    if (!support.supported) {
      const err = new Error(support.reason || 'پشتیبانی مرورگر کافی نیست.');
      this.setStatus('error', err.message);
      throw err;
    }

    this.loadPromise = (async () => {
      try {
        this.modelCached = await isPersianModelCached();
        this.setStatus('downloading', null);

        const totalAll =
          TINYASR_FA_ASSETS.estimatedBytes.wasm +
          TINYASR_FA_ASSETS.estimatedBytes.vad +
          TINYASR_FA_ASSETS.estimatedBytes.para +
          TINYASR_FA_ASSETS.estimatedBytes.model;

        const updateCompositeProgress = (
          stage: TinyAsrDownloadProgress['stage'],
          label: string,
          completedBefore: number,
          loaded: number,
          total: number,
          fromCache: boolean,
        ) => {
          const aggregateLoaded = Math.min(totalAll, completedBefore + loaded);
          const pct = Math.min(100, Math.round((aggregateLoaded / totalAll) * 100));
          this.setProgress({
            stage,
            label,
            loadedBytes: aggregateLoaded,
            totalBytes: totalAll,
            percent: fromCache ? Math.max(pct, 10) : pct,
            fromCache,
          });
        };

        let completed = 0;

        // 1) Fetch TinyASR WASM (relaxed SIMD preferred, plain SIMD128 fallback)
        const wasmAsset = await pickWasmAsset((loaded, total, fromCache) => {
          updateCompositeProgress(
            'wasm',
            fromCache ? 'در حال خواندن موتور WebAssembly از حافظه آفلاین...' : 'در حال دریافت موتور WebAssembly...',
            completed,
            loaded,
            total,
            fromCache,
          );
        });
        this.relaxedSimd = wasmAsset.relaxedSimd;
        completed += TINYASR_FA_ASSETS.estimatedBytes.wasm;

        // 2) Fetch Silero VAD
        const vadAsset = await fetchCachedAsset(
          TINYASR_FA_ASSETS.vadUrl,
          TINYASR_FA_ASSETS.estimatedBytes.vad,
          (loaded, total, fromCache) => {
            updateCompositeProgress(
              'vad',
              fromCache ? 'در حال خواندن تشخیص‌دهنده سکوت از حافظه آفلاین...' : 'در حال دریافت تشخیص‌دهنده سکوت (VAD)...',
              completed,
              loaded,
              total,
              fromCache,
            );
          },
        );
        completed += TINYASR_FA_ASSETS.estimatedBytes.vad;

        // 3) Fetch TinyPar (optional paragraph segmentation)
        let paraBuffer: ArrayBuffer | null = null;
        try {
          const paraAsset = await fetchCachedAsset(
            TINYASR_FA_ASSETS.paraUrl,
            TINYASR_FA_ASSETS.estimatedBytes.para,
            (loaded, total, fromCache) => {
              updateCompositeProgress(
                'para',
                fromCache ? 'در حال خواندن ماژول پاراگراف‌بندی...' : 'در حال دریافت ماژول پاراگراف‌بندی...',
                completed,
                loaded,
                total,
                fromCache,
              );
            },
          );
          paraBuffer = paraAsset.buffer;
        } catch {
          paraBuffer = null;
        }
        completed += TINYASR_FA_ASSETS.estimatedBytes.para;

        // 4) Fetch Persian model pack (fa.tzf.gz)
        const modelAsset = await fetchCachedAsset(
          TINYASR_FA_ASSETS.modelUrl,
          TINYASR_FA_ASSETS.estimatedBytes.model,
          (loaded, total, fromCache) => {
            updateCompositeProgress(
              'model',
              fromCache ? 'در حال خواندن مدل فارسی از حافظه آفلاین...' : 'در حال دریافت مدل فارسی آفلاین (یک‌بار مصرف)...',
              completed,
              loaded,
              total,
              fromCache,
            );
          },
        );
        this.modelCached = true;

        // 5) Spawn Web Worker & initialize WASM + Persian model off the main thread
        this.setStatus('loading', null);
        this.setProgress({
          stage: 'initializing',
          label: 'در حال آماده‌سازی مدل فارسی در پس‌زمینه (Web Worker)...',
          loadedBytes: totalAll,
          totalBytes: totalAll,
          percent: 100,
          fromCache: modelAsset.fromCache,
        });

        this.worker = this.createWorker();
        this.worker.onmessage = this.handleWorkerMessage;
        this.worker.onerror = this.handleWorkerError;

        await new Promise<void>((resolve, reject) => {
          this.readyResolver = resolve;
          this.readyRejecter = reject;
          const transfer: Transferable[] = [wasmAsset.buffer, vadAsset.buffer];
          if (paraBuffer) transfer.push(paraBuffer);
          this.postToWorker(
            {
              type: 'init',
              wasm: wasmAsset.buffer,
              vad: vadAsset.buffer,
              para: paraBuffer,
            },
            transfer,
          );
        });

        await new Promise<void>((resolve, reject) => {
          this.modelResolver = resolve;
          this.modelRejecter = reject;
          this.postToWorker(
            {
              type: 'load_model',
              file: TINYASR_FA_ASSETS.modelFile,
              buf: modelAsset.buffer,
            },
            [modelAsset.buffer],
          );
        });

        this.ready = true;
        this.setProgress(null);
        this.setStatus('ready', null);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'خطا در آماده‌سازی موتور تشخیص گفتار فارسی.';
        this.disposeWorker();
        this.setProgress(null);
        this.setStatus('error', message);
        throw err;
      } finally {
        this.loadPromise = null;
      }
    })();

    return this.loadPromise;
  }

  async startSession(): Promise<void> {
    await this.ensureReady();
    this.transcriptState = createEmptyTranscriptState();
    this.postToWorker({
      type: 'start',
      file: TINYASR_FA_ASSETS.modelFile,
      lang: TINYASR_FA_ASSETS.lang,
    });
    this.setStatus('recording', null);
  }

  pushAudioChunk(chunk: Float32Array): void {
    if (this.status !== 'recording' || !this.worker || chunk.length === 0) return;
    // Transfer ownership zero-copy to keep UI thread completely unblocked
    const transferable = chunk.byteOffset === 0 && chunk.byteLength === chunk.buffer.byteLength
      ? chunk
      : chunk.slice();
    this.worker.postMessage({ type: 'audio', chunk: transferable }, [transferable.buffer]);
  }

  async stopSession(): Promise<string> {
    if (!this.worker || this.status !== 'recording') {
      return buildTranscriptSnapshot(this.transcriptState).fullText;
    }
    this.setStatus('finalizing', null);
    return new Promise<string>((resolve) => {
      const timeoutId = window.setTimeout(() => {
        if (this.stopResolver) {
          this.stopResolver(buildTranscriptSnapshot(this.transcriptState).fullText);
          this.stopResolver = null;
          this.setStatus(this.ready ? 'ready' : 'idle', null);
        }
      }, 6000);

      this.stopResolver = (text) => {
        window.clearTimeout(timeoutId);
        resolve(text);
      };
      this.postToWorker({ type: 'stop' });
    });
  }

  cancelSession(): void {
    if (this.worker && (this.status === 'recording' || this.status === 'finalizing')) {
      this.postToWorker({ type: 'cancel' });
    }
    this.transcriptState = createEmptyTranscriptState();
    this.setStatus(this.ready ? 'ready' : 'idle', null);
  }

  resetTranscript(): void {
    this.transcriptState = createEmptyTranscriptState();
    this.emit();
  }

  private disposeWorker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'dispose' });
      } catch {
        // Ignore postMessage on dead worker
      }
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
  }

  dispose(): void {
    this.disposeWorker();
    this.transcriptState = createEmptyTranscriptState();
    this.setProgress(null);
    this.setStatus('idle', null);
  }
}

let singletonEngine: TinyAsrEngine | null = null;

export function getTinyAsrEngine(): TinyAsrEngine {
  if (!singletonEngine) {
    singletonEngine = new TinyAsrEngine();
  }
  return singletonEngine;
}
