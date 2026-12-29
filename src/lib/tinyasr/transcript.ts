import type {
  TinyAsrEvent,
  TinyAsrTranscriptSnapshot,
  TinyAsrTranscriptState,
  TinyAsrWordToken,
  TranscriptInsertMode,
} from './types';

export function createEmptyTranscriptState(): TinyAsrTranscriptState {
  return {
    paragraphs: [[]],
    open: [],
    tail: [],
  };
}

export function formatWordTokens(tokens: TinyAsrWordToken[]): string {
  if (!tokens.length) return '';
  let out = '';
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!token || typeof token.text !== 'string') continue;
    if (token.text === '\n' || token.text === '\n\n') {
      out += token.text;
      continue;
    }
    const prev = i > 0 ? tokens[i - 1] : null;
    const prevIsBreak = prev && (prev.text === '\n' || prev.text === '\n\n');
    const needsSpace = i > 0 && !token.join && !prevIsBreak && out.length > 0;
    out += (needsSpace ? ' ' : '') + token.text;
  }
  return out;
}

export function applyTinyAsrEvents(
  state: TinyAsrTranscriptState,
  events: TinyAsrEvent[],
  reset = false,
): TinyAsrTranscriptState {
  const paragraphs: TinyAsrWordToken[][] = reset
    ? [[]]
    : state.paragraphs.map((p) => p.slice());
  if (!paragraphs.length) paragraphs.push([]);

  let open = reset ? [] : state.open.slice();
  let tail = reset ? [] : state.tail.slice();

  for (const ev of events) {
    if (!ev) continue;
    if (ev.type === 'commit') {
      if (Array.isArray(ev.words) && ev.words.length > 0) {
        paragraphs[paragraphs.length - 1].push(...ev.words);
      }
      open = [];
      tail = [];
    } else if (ev.type === 'replace') {
      const nextWords = Array.isArray(ev.words) ? ev.words.slice() : [];
      paragraphs[paragraphs.length - 1] = nextWords;
      open = [];
      tail = [];
    } else if (ev.type === 'partial') {
      open = Array.isArray(ev.open) ? ev.open.slice() : [];
      tail = Array.isArray(ev.tail) ? ev.tail.slice() : [];
    }
  }

  return { paragraphs, open, tail };
}

export function buildTranscriptSnapshot(state: TinyAsrTranscriptState): TinyAsrTranscriptSnapshot {
  const committedText = state.paragraphs
    .map((p) => formatWordTokens(p).trim())
    .filter((s) => s.length > 0)
    .join('\n\n');

  const openText = formatWordTokens(state.open).trim();
  const tailText = formatWordTokens(state.tail).trim();

  const parts: string[] = [];
  if (committedText) parts.push(committedText);
  if (openText) parts.push(openText);
  if (tailText) parts.push(tailText);

  return {
    committedText,
    openText,
    tailText,
    fullText: parts.join(' ').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').trim(),
  };
}

export function insertTranscriptText(
  existingValue: string,
  recognizedText: string,
  mode: TranscriptInsertMode,
): string {
  const cleanTranscript = recognizedText.trim();
  if (!cleanTranscript) return existingValue;
  if (mode === 'replace') return cleanTranscript;

  const trimmedExisting = existingValue.trimEnd();
  if (!trimmedExisting) return cleanTranscript;

  const separator = /\s$/.test(existingValue) ? '' : trimmedExisting.includes('\n') ? '\n' : ' ';
  return `${trimmedExisting}${separator}${cleanTranscript}`;
}

export function computeWaveformBars(
  samples: Uint8Array | ArrayLike<number>,
  barCount: number,
  sensitivity = 1.6,
): number[] {
  const count = Math.max(4, Math.floor(barCount));
  const bars = new Array<number>(count).fill(0);
  const len = samples.length;
  if (len === 0) return bars;

  const centerOffset = 128;
  const binSize = Math.max(1, Math.floor(len / count));

  for (let i = 0; i < count; i += 1) {
    const start = i * binSize;
    const end = Math.min(len, start + binSize);
    let sumSq = 0;
    let peak = 0;
    for (let j = start; j < end; j += 1) {
      const normalized = Math.abs(samples[j] - centerOffset) / 128;
      sumSq += normalized * normalized;
      if (normalized > peak) peak = normalized;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    const energy = (rms * 0.65 + peak * 0.35) * sensitivity;
    bars[i] = Math.max(0.06, Math.min(1, energy));
  }

  return bars;
}

export function formatRecordingDuration(totalSeconds: number, persianDigits = true): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  const raw = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  if (!persianDigits) return raw;
  const faDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return raw.replace(/\d/g, (d) => faDigits[Number(d)]);
}
