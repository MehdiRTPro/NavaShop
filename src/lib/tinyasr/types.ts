export type TinyAsrEngineStatus =
  | 'idle'
  | 'downloading'
  | 'loading'
  | 'ready'
  | 'recording'
  | 'finalizing'
  | 'error';

export type TranscriptInsertMode = 'append' | 'replace';

export interface TinyAsrWordToken {
  text: string;
  start?: number;
  end?: number;
  join?: boolean;
}

export type TinyAsrEvent =
  | { type: 'commit'; words: TinyAsrWordToken[] }
  | { type: 'replace'; words: TinyAsrWordToken[] }
  | { type: 'partial'; open: TinyAsrWordToken[]; tail: TinyAsrWordToken[] };

export interface TinyAsrTranscriptState {
  paragraphs: TinyAsrWordToken[][];
  open: TinyAsrWordToken[];
  tail: TinyAsrWordToken[];
}

export interface TinyAsrTranscriptSnapshot {
  committedText: string;
  openText: string;
  tailText: string;
  fullText: string;
}

export interface TinyAsrDownloadProgress {
  stage: 'wasm' | 'vad' | 'para' | 'model' | 'initializing';
  label: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  fromCache: boolean;
}

export interface TinyAsrEngineSnapshot {
  status: TinyAsrEngineStatus;
  progress: TinyAsrDownloadProgress | null;
  transcript: TinyAsrTranscriptSnapshot;
  error: string | null;
  modelCached: boolean;
  ready: boolean;
  relaxedSimd: boolean;
}

export const TINYASR_FA_ASSETS = {
  cacheName: 'novashop-tinyasr-fa-v1',
  lang: 'fa',
  modelFile: 'fa.tzf',
  wasmRelaxedUrl: '/tinyasr/tinyasr-relaxed.wasm',
  wasmPlainUrl: '/tinyasr/tinyasr.wasm',
  vadUrl: '/tinyasr/models/silero_vad.onnx.gz',
  paraUrl: '/tinyasr/models/tinypar.tpar.gz',
  modelUrl: '/tinyasr/models/fa.tzf.gz',
  estimatedBytes: {
    wasm: 885_977,
    vad: 1_936_861,
    para: 714_848,
    model: 35_815_700,
  },
} as const;

export type TinyAsrWorkerRequest =
  | { type: 'init'; wasm: ArrayBuffer; vad: ArrayBuffer; para: ArrayBuffer | null }
  | { type: 'load_model'; file: string; buf: ArrayBuffer }
  | { type: 'start'; file: string; lang: string }
  | { type: 'audio'; chunk: Float32Array }
  | { type: 'stop' }
  | { type: 'cancel' }
  | { type: 'dispose' };

export type TinyAsrWorkerResponse =
  | { type: 'ready' }
  | { type: 'model_loaded'; file: string; ms: number }
  | { type: 'events'; ev: TinyAsrEvent[]; reset?: boolean }
  | { type: 'stopped' }
  | { type: 'error'; text: string };
