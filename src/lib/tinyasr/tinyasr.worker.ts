/// <reference lib="webworker" />

import type { TinyAsrEvent, TinyAsrWorkerRequest, TinyAsrWorkerResponse } from './types';

interface TinyAsrWasmExports {
  memory: WebAssembly.Memory;
  tinyasr_alloc: (len: number) => number;
  tinyasr_dealloc: (ptr: number, len: number) => void;
  tinyasr_clock: () => number;
  tinyasr_load: (
    modelPtr: number,
    modelLen: number,
    vadPtr: number,
    vadLen: number,
    errPtr: number,
    errLen: number,
  ) => number;
  tinyasr_set_para?: (
    modelsPtr: number,
    paraPtr: number,
    paraLen: number,
    errPtr: number,
    errLen: number,
  ) => number;
  tinyasr_session_new: (
    modelsPtr: number,
    langPtr: number,
    clock: number,
    beam: number,
    options: number,
    errPtr: number,
    errLen: number,
  ) => number;
  tinyasr_session_push: (sessionPtr: number, pcmPtr: number, pcmLen: number) => number;
  tinyasr_session_finish: (sessionPtr: number) => number;
  tinyasr_session_free: (sessionPtr: number) => void;
  tinyasr_models_free?: (modelsPtr: number) => void;
}

const BEAM_WIDTH = 1;
const ERR_BUFFER_SMALL = 256;
const ERR_BUFFER_LARGE = 512;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

let wasmExports: TinyAsrWasmExports | null = null;
let memoryRef: WebAssembly.Memory | null = null;
let vadBytes: Uint8Array | null = null;
let paraBytes: Uint8Array | null = null;

const loadedModels = new Map<string, number>();
let activeModelPtr = 0;
let activeSessionPtr = 0;

function post(message: TinyAsrWorkerResponse): void {
  self.postMessage(message);
}

function getMemU8(): Uint8Array {
  if (!memoryRef) throw new Error('حافظه WebAssembly مقداردهی نشده است.');
  return new Uint8Array(memoryRef.buffer);
}

function readCString(ptr: number): string | null {
  if (!ptr) return null;
  const mem = getMemU8();
  let end = ptr;
  while (end < mem.length && mem[end] !== 0) {
    end += 1;
  }
  return textDecoder.decode(mem.subarray(ptr, end));
}

function allocBytes(bytes: Uint8Array): [number, number] {
  if (!wasmExports) throw new Error('موتور TinyASR آماده نیست.');
  const ptr = wasmExports.tinyasr_alloc(bytes.byteLength);
  getMemU8().set(bytes, ptr);
  return [ptr, bytes.byteLength];
}

function allocCString(text: string): [number, number] {
  return allocBytes(textEncoder.encode(`${text}\0`));
}

function dealloc([ptr, len]: [number, number]): void {
  if (wasmExports && ptr && len > 0) {
    wasmExports.tinyasr_dealloc(ptr, len);
  }
}

function withFloat32Pcm<T>(chunk: Float32Array, fn: (ptr: number) => T): T {
  if (!wasmExports || !memoryRef) throw new Error('موتور TinyASR آماده نیست.');
  const byteLen = chunk.length * 4;
  const ptr = wasmExports.tinyasr_alloc(byteLen);
  try {
    // Re-read memoryRef.buffer immediately after alloc in case WASM memory grew
    new Float32Array(memoryRef.buffer, ptr, chunk.length).set(chunk);
    return fn(ptr);
  } finally {
    wasmExports.tinyasr_dealloc(ptr, byteLen);
  }
}

async function gunzipInsideWorker(buf: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(buf);
  if (bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('مرورگر از DecompressionStream پشتیبانی نمی‌کند.');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const unpacked = await new Response(stream).arrayBuffer();
    return new Uint8Array(unpacked);
  }
  return bytes;
}

function parseEventsJson(ptr: number): TinyAsrEvent[] {
  const raw = readCString(ptr);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TinyAsrEvent[]) : [];
  } catch {
    return [];
  }
}

function finishActiveSession(emitEvents: boolean): void {
  if (!wasmExports || !activeSessionPtr) return;
  const session = activeSessionPtr;
  activeSessionPtr = 0;
  try {
    if (emitEvents) {
      const evPtr = wasmExports.tinyasr_session_finish(session);
      const events = parseEventsJson(evPtr);
      if (events.length > 0) {
        post({ type: 'events', ev: events });
      }
    }
  } finally {
    wasmExports.tinyasr_session_free(session);
  }
}

function createSession(lang: string): number {
  if (!wasmExports || !activeModelPtr) {
    throw new Error('مدل فارسی هنوز بارگذاری نشده است.');
  }
  const langBuf = allocCString(lang);
  const errPtr = wasmExports.tinyasr_alloc(ERR_BUFFER_LARGE);
  try {
    getMemU8()[errPtr] = 0;
    const sessionPtr = wasmExports.tinyasr_session_new(
      activeModelPtr,
      langBuf[0],
      wasmExports.tinyasr_clock(),
      BEAM_WIDTH,
      0,
      errPtr,
      ERR_BUFFER_LARGE,
    );
    if (!sessionPtr) {
      const errMsg = readCString(errPtr);
      throw new Error(errMsg || 'ایجاد نشست تشخیص گفتار فارسی ممکن نشد.');
    }
    return sessionPtr;
  } finally {
    dealloc(langBuf);
    wasmExports.tinyasr_dealloc(errPtr, ERR_BUFFER_LARGE);
  }
}

async function handleInit(req: Extract<TinyAsrWorkerRequest, { type: 'init' }>): Promise<void> {
  vadBytes = await gunzipInsideWorker(req.vad);
  paraBytes = req.para ? await gunzipInsideWorker(req.para) : null;

  const module = await WebAssembly.compile(req.wasm);
  const instance = await WebAssembly.instantiate(module, {
    env: {
      now: () => performance.now() / 1000,
    },
  });

  wasmExports = instance.exports as unknown as TinyAsrWasmExports;
  memoryRef = wasmExports.memory;
  post({ type: 'ready' });
}

async function handleLoadModel(req: Extract<TinyAsrWorkerRequest, { type: 'load_model' }>): Promise<void> {
  if (!wasmExports || !vadBytes) {
    throw new Error('موتور WebAssembly قبل از بارگذاری مدل باید مقداردهی شود.');
  }
  if (loadedModels.has(req.file)) {
    post({ type: 'model_loaded', file: req.file, ms: 0 });
    return;
  }

  const startedAt = performance.now();
  const modelBytes = await gunzipInsideWorker(req.buf);
  const modelAlloc = allocBytes(modelBytes);
  const vadAlloc = allocBytes(vadBytes);
  const errPtr = wasmExports.tinyasr_alloc(ERR_BUFFER_SMALL);

  let modelPtr = 0;
  try {
    getMemU8()[errPtr] = 0;
    modelPtr = wasmExports.tinyasr_load(
      modelAlloc[0],
      modelAlloc[1],
      vadAlloc[0],
      vadAlloc[1],
      errPtr,
      ERR_BUFFER_SMALL,
    );
    if (!modelPtr) {
      const errMsg = readCString(errPtr);
      throw new Error(errMsg || `بارگذاری مدل ${req.file} ناموفق بود.`);
    }
  } finally {
    dealloc(modelAlloc);
    dealloc(vadAlloc);
    wasmExports.tinyasr_dealloc(errPtr, ERR_BUFFER_SMALL);
  }

  if (paraBytes && wasmExports.tinyasr_set_para) {
    const paraAlloc = allocBytes(paraBytes);
    const paraErrPtr = wasmExports.tinyasr_alloc(ERR_BUFFER_SMALL);
    try {
      getMemU8()[paraErrPtr] = 0;
      wasmExports.tinyasr_set_para(modelPtr, paraAlloc[0], paraAlloc[1], paraErrPtr, ERR_BUFFER_SMALL);
    } finally {
      dealloc(paraAlloc);
      wasmExports.tinyasr_dealloc(paraErrPtr, ERR_BUFFER_SMALL);
    }
  }

  loadedModels.set(req.file, modelPtr);
  post({ type: 'model_loaded', file: req.file, ms: Math.round(performance.now() - startedAt) });
}

function handleStart(req: Extract<TinyAsrWorkerRequest, { type: 'start' }>): void {
  finishActiveSession(false);
  const modelPtr = loadedModels.get(req.file);
  if (!modelPtr) {
    throw new Error('مدل فارسی در حافظه کارگر یافت نشد.');
  }
  activeModelPtr = modelPtr;
  activeSessionPtr = createSession(req.lang);
}

function handleAudio(chunk: Float32Array): void {
  if (!wasmExports || !activeSessionPtr || !chunk || chunk.length === 0) return;
  const evPtr = withFloat32Pcm(chunk, (pcmPtr) =>
    wasmExports!.tinyasr_session_push(activeSessionPtr, pcmPtr, chunk.length),
  );
  const events = parseEventsJson(evPtr);
  if (events.length > 0) {
    post({ type: 'events', ev: events });
  }
}

function handleDispose(): void {
  finishActiveSession(false);
  if (wasmExports?.tinyasr_models_free) {
    for (const ptr of loadedModels.values()) {
      wasmExports.tinyasr_models_free(ptr);
    }
  }
  loadedModels.clear();
  activeModelPtr = 0;
  vadBytes = null;
  paraBytes = null;
  wasmExports = null;
  memoryRef = null;
}

self.onmessage = async (ev: MessageEvent<TinyAsrWorkerRequest>) => {
  const req = ev.data;
  if (!req || !req.type) return;

  try {
    switch (req.type) {
      case 'init':
        await handleInit(req);
        break;
      case 'load_model':
        await handleLoadModel(req);
        break;
      case 'start':
        handleStart(req);
        break;
      case 'audio':
        handleAudio(req.chunk);
        break;
      case 'stop':
        finishActiveSession(true);
        post({ type: 'stopped' });
        break;
      case 'cancel':
        finishActiveSession(false);
        post({ type: 'stopped' });
        break;
      case 'dispose':
        handleDispose();
        break;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({ type: 'error', text: message });
  }
};
