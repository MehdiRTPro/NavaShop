import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Mic, RotateCcw, Square, Volume2 } from 'lucide-react';
import { mapMicrophoneErrorMessage, startMicrophoneCapture, type MicrophoneCaptureSession } from '../../lib/tinyasr/audio-capture';
import { getTinyAsrEngine } from '../../lib/tinyasr/engine';
import { formatRecordingDuration } from '../../lib/tinyasr/transcript';
import type { TinyAsrEngineSnapshot, TranscriptInsertMode } from '../../lib/tinyasr/types';
import { toPersianDigits } from '../../lib/money';
import { AudioWaveformCanvas } from './AudioWaveformCanvas';

type ActionVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

function ActionButton({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ActionVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const sizeCls = size === 'sm' ? 'px-3 py-1.5 text-xs min-h-[36px]' : 'px-4 py-2 text-sm min-h-[40px]';
  const varCls =
    variant === 'primary'
      ? 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
      : variant === 'danger'
        ? 'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500'
        : variant === 'ghost'
          ? 'bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80';

  return (
    <button disabled={disabled || loading} className={`${base} ${sizeCls} ${varCls} ${className}`} {...rest}>
      {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export interface VoiceInputModalProps {
  open: boolean;
  existingText: string;
  onConfirm: (text: string, mode: TranscriptInsertMode) => void;
  onClose: () => void;
}

type ModalPhase = 'initializing' | 'recording' | 'finalizing' | 'review' | 'error';

function formatMegabytes(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  return toPersianDigits(mb.toFixed(1));
}

export function VoiceInputModal({ open, existingText, onConfirm, onClose }: VoiceInputModalProps) {
  const [phase, setPhase] = useState<ModalPhase>('initializing');
  const [snapshot, setSnapshot] = useState<TinyAsrEngineSnapshot>(() => getTinyAsrEngine().getSnapshot());
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [previewText, setPreviewText] = useState('');
  const [insertMode, setInsertMode] = useState<TranscriptInsertMode>(existingText.trim() ? 'append' : 'replace');
  const [localError, setLocalError] = useState<string | null>(null);

  const micRef = useRef<MicrophoneCaptureSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const sessionTokenRef = useRef(0);

  const stopMicAndTimer = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const activeMic = micRef.current;
    micRef.current = null;
    setAnalyser(null);
    if (activeMic) {
      await activeMic.stop();
    }
  }, []);

  const beginRecordingFlow = useCallback(async () => {
    const token = ++sessionTokenRef.current;
    setLocalError(null);
    setPreviewText('');
    setElapsedSec(0);
    setPhase('initializing');

    const engine = getTinyAsrEngine();
    try {
      await engine.startSession();
      if (!mountedRef.current || sessionTokenRef.current !== token) {
        engine.cancelSession();
        return;
      }

      const capture = await startMicrophoneCapture((chunk) => {
        if (mountedRef.current && sessionTokenRef.current === token) {
          engine.pushAudioChunk(chunk);
        }
      });

      if (!mountedRef.current || sessionTokenRef.current !== token) {
        await capture.stop();
        engine.cancelSession();
        return;
      }

      micRef.current = capture;
      setAnalyser(capture.analyser);
      setPhase('recording');

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        if (mountedRef.current) {
          setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
        }
      }, 250);
    } catch (err) {
      if (!mountedRef.current || sessionTokenRef.current !== token) return;
      await stopMicAndTimer();
      engine.cancelSession();
      setLocalError(mapMicrophoneErrorMessage(err));
      setPhase('error');
    }
  }, [stopMicAndTimer]);

  const handleStopAndReview = useCallback(async () => {
    const engine = getTinyAsrEngine();
    setPhase('finalizing');
    await stopMicAndTimer();
    const finalText = await engine.stopSession();
    if (!mountedRef.current) return;
    setPreviewText(finalText);
    setPhase('review');
  }, [stopMicAndTimer]);

  const handleCancel = useCallback(async () => {
    sessionTokenRef.current += 1;
    await stopMicAndTimer();
    getTinyAsrEngine().cancelSession();
    onClose();
  }, [onClose, stopMicAndTimer]);

  useEffect(() => {
    mountedRef.current = true;
    const engine = getTinyAsrEngine();
    const unsubscribe = engine.subscribe((next) => {
      if (mountedRef.current) {
        setSnapshot(next);
      }
    });
    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!open) {
      sessionTokenRef.current += 1;
      void stopMicAndTimer();
      return;
    }

    setInsertMode(existingText.trim() ? 'append' : 'replace');
    void beginRecordingFlow();

    return () => {
      sessionTokenRef.current += 1;
      void stopMicAndTimer();
      getTinyAsrEngine().cancelSession();
    };
  }, [open, beginRecordingFlow, stopMicAndTimer, existingText]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        void handleCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleCancel]);

  if (!open) return null;

  const errorMessage = localError || snapshot.error;
  const hasExistingText = existingText.trim().length > 0;
  const canConfirm = previewText.trim().length > 0;

  const liveCommitted = snapshot.transcript.committedText;
  const livePending = [snapshot.transcript.openText, snapshot.transcript.tailText].filter(Boolean).join(' ');
  const hasLiveText = Boolean(liveCommitted || livePending);

  const statusText =
    phase === 'initializing'
      ? snapshot.progress?.label || 'در حال آماده‌سازی میکروفون و مدل فارسی...'
      : phase === 'recording'
        ? 'در حال ضبط و تبدیل زنده گفتار فارسی'
        : phase === 'finalizing'
          ? 'در حال نهایی‌سازی متن تشخیص‌داده‌شده...'
          : phase === 'review'
            ? 'متن آماده تایید و ویرایش است'
            : 'خطا در ضبط یا پردازش صدا';

  const modalContent = (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/45 dark:bg-black/75 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="تبدیل گفتار فارسی به متن (آفلاین)"
    >
      <div
        dir="rtl"
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Mic className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              تبدیل گفتار به متن (فارسی)
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>آفلاین</span>
              <span aria-hidden="true">·</span>
              <span>پردازش محلی در مرورگر (Web Worker)</span>
              {snapshot.modelCached && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">مدل کش‌شده و آماده</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCancel()}
            className="text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            بستن
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Status line + timer */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200 min-w-0" role="status">
              {phase === 'recording' ? (
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse shrink-0" aria-hidden="true" />
              ) : phase === 'initializing' || phase === 'finalizing' ? (
                <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              ) : phase === 'review' ? (
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{statusText}</span>
            </div>

            {(phase === 'recording' || phase === 'finalizing' || phase === 'review') && (
              <span className="text-sm font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300 shrink-0" dir="ltr">
                {formatRecordingDuration(elapsedSec, true)}
              </span>
            )}
          </div>

          {/* First-time Offline Model Download Progress */}
          {phase === 'initializing' && snapshot.progress && (
            <div className="space-y-2">
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-teal-700 dark:bg-teal-400 transition-transform duration-200 origin-right"
                  style={{ width: `${Math.max(4, Math.min(100, snapshot.progress.percent))}%` }}
                  role="progressbar"
                  aria-valuenow={snapshot.progress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {snapshot.progress.fromCache ? 'خواندن از حافظه آفلاین' : 'دریافت یک‌باره برای استفاده آفلاین'}
                </span>
                <span>
                  {formatMegabytes(snapshot.progress.loadedBytes)} از {formatMegabytes(snapshot.progress.totalBytes)} مگابایت ({toPersianDigits(String(snapshot.progress.percent))}٪)
                </span>
              </div>
            </div>
          )}

          {/* Real-Time Animated Audio Waveform Visualizer Canvas */}
          {(phase === 'recording' || phase === 'finalizing' || phase === 'initializing') && (
            <AudioWaveformCanvas
              analyser={phase === 'recording' ? analyser : null}
              active={phase === 'recording'}
              mode={phase === 'recording' ? 'recording' : phase === 'finalizing' || phase === 'initializing' ? 'processing' : 'idle'}
            />
          )}

          {/* Live Transcript Feed (during recording / finalizing) */}
          {(phase === 'recording' || phase === 'finalizing') && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">پیش‌نمایش زنده متن</p>
              <div className="min-h-[112px] max-h-[200px] overflow-y-auto p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 text-sm leading-relaxed text-right">
                {hasLiveText ? (
                  <p className="whitespace-pre-wrap">
                    <span className="text-slate-900 dark:text-slate-100">{liveCommitted}</span>
                    {liveCommitted && livePending ? ' ' : ''}
                    {livePending && (
                      <span className="text-teal-700 dark:text-teal-400">{livePending}</span>
                    )}
                  </p>
                ) : (
                  <p className="text-slate-400 dark:text-slate-500 text-xs">
                    شروع به صحبت کنید؛ کلمات فارسی پس از تشخیص بلافاصله اینجا نمایش داده می‌شوند...
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Editable Preview After Stopping */}
          {phase === 'review' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="tinyasr-preview-editor"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  پیش‌نمایش نهایی (قابل ویرایش پیش از درج)
                </label>
                <textarea
                  id="tinyasr-preview-editor"
                  rows={5}
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                  placeholder="گفتاری تشخیص داده نشد. می‌توانید مجدداً ضبط کنید یا متن را اینجا بنویسید."
                  className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-teal-700 dark:focus:border-teal-400 focus:ring-1 focus:ring-teal-700 dark:focus:ring-teal-400"
                />
              </div>

              {hasExistingText && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-600 dark:text-slate-300">نحوه درج در فیلد متن:</span>
                  <div
                    className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950"
                    role="group"
                    aria-label="نحوه درج متن گفتاری"
                  >
                    <button
                      type="button"
                      onClick={() => setInsertMode('append')}
                      aria-pressed={insertMode === 'append'}
                      className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        insertMode === 'append'
                          ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white font-semibold shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      افزودن به انتهای متن
                    </button>
                    <button
                      type="button"
                      onClick={() => setInsertMode('replace')}
                      aria-pressed={insertMode === 'replace'}
                      className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        insertMode === 'replace'
                          ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white font-semibold shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      جایگزینی کل متن
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Error State */}
          {phase === 'error' && (
            <div className="p-4 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-200 leading-relaxed" role="alert">
              {errorMessage || 'امکان شروع تشخیص گفتار فارسی وجود ندارد.'}
            </div>
          )}

          {/* Actions Footer */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <ActionButton type="button" variant="ghost" size="sm" onClick={() => void handleCancel()}>
              انصراف
            </ActionButton>

            <div className="flex flex-wrap items-center gap-2">
              {phase === 'recording' && (
                <ActionButton type="button" variant="danger" onClick={() => void handleStopAndReview()}>
                  <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  پایان ضبط و پیش‌نمایش
                </ActionButton>
              )}

              {phase === 'finalizing' && (
                <ActionButton type="button" variant="secondary" loading disabled>
                  در حال نهایی‌سازی...
                </ActionButton>
              )}

              {phase === 'review' && (
                <>
                  <ActionButton type="button" variant="secondary" onClick={() => void beginRecordingFlow()}>
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    ضبط مجدد
                  </ActionButton>
                  <ActionButton
                    type="button"
                    variant="primary"
                    disabled={!canConfirm}
                    onClick={() => onConfirm(previewText.trim(), hasExistingText ? insertMode : 'replace')}
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    تایید و درج در فیلد
                  </ActionButton>
                </>
              )}

              {phase === 'error' && (
                <ActionButton type="button" variant="primary" onClick={() => void beginRecordingFlow()}>
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  تلاش مجدد
                </ActionButton>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
