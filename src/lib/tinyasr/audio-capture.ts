export interface MicrophoneCaptureSession {
  analyser: AnalyserNode;
  sampleRate: number;
  stop: () => Promise<void>;
}

const RESAMPLE_WORKLET_CODE = `
class TinyAsrResampleProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.phase = 0;
    this.prevSample = 0;
    this.lastFiltered = 0;
    this.buffer = [];
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || channel.length === 0) return true;

    const r = this.ratio;
    const n = channel.length;
    const filtered = new Float32Array(n);

    for (let i = 0; i < n; i += 1) {
      const a = i > 0 ? channel[i - 1] : this.prevSample;
      const b = channel[i];
      const c = i + 1 < n ? channel[i + 1] : channel[i];
      filtered[i] = r >= 2 ? (a + b + c) / 3 : b;
    }

    let t = this.phase;
    while (t < n - 1) {
      const idx = Math.floor(t);
      const frac = t - idx;
      const left = idx < 0 ? this.lastFiltered : filtered[idx];
      const right = filtered[idx + 1];
      this.buffer.push(left + (right - left) * frac);
      t += r;
    }

    this.phase = t - n;
    this.prevSample = channel[n - 1];
    this.lastFiltered = filtered[n - 1];

    // Emit 40 ms chunks (640 samples at 16 kHz)
    while (this.buffer.length >= 640) {
      const out = Float32Array.from(this.buffer.slice(0, 640));
      this.buffer = this.buffer.slice(640);
      this.port.postMessage(out, [out.buffer]);
    }
    return true;
  }
}
registerProcessor('tinyasr-resample-processor', TinyAsrResampleProcessor);
`;

function downsampleLinear(input: Float32Array, inputRate: number, outputRate = 16000): Float32Array {
  if (inputRate === outputRate) return input.slice();
  const ratio = inputRate / outputRate;
  const outputLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outputLen);
  for (let i = 0; i < outputLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] ?? 0;
    const b = input[Math.min(input.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export function mapMicrophoneErrorMessage(err: unknown): string {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'دسترسی به میکروفون رد شد. لطفاً در تنظیمات مرورگر مجوز استفاده از میکروفون را برای این صفحه فعال کنید.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'هیچ میکروفونی روی دستگاه شما شناسایی نشد. لطفاً اتصال میکروفون را بررسی کنید.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'میکروفون توسط برنامه دیگری در حال استفاده است یا امکان دسترسی به آن وجود ندارد.';
  }
  if (name === 'SecurityError') {
    return 'دسترسی به میکروفون نیازمند بستر امن (HTTPS یا localhost) است.';
  }
  return err instanceof Error && err.message
    ? err.message
    : 'شروع ضبط صدا با خطا مواجه شد. لطفاً دوباره تلاش کنید.';
}

export async function startMicrophoneCapture(
  onChunk: (chunk: Float32Array) => void,
): Promise<MicrophoneCaptureSession> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('مرورگر شما از ضبط صوت میکروفون پشتیبانی نمی‌کند.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });

  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('مرورگر شما از Web Audio API پشتیبانی نمی‌کند.');
  }

  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.72;
  source.connect(analyser);

  let workletUrl: string | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let scriptNode: ScriptProcessorNode | null = null;
  let muteGain: GainNode | null = null;
  let closed = false;

  try {
    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      workletUrl = URL.createObjectURL(new Blob([RESAMPLE_WORKLET_CODE], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(workletUrl);
      workletNode = new AudioWorkletNode(ctx, 'tinyasr-resample-processor');
      workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
        if (!closed && ev.data instanceof Float32Array && ev.data.length > 0) {
          onChunk(ev.data);
        }
      };
      source.connect(workletNode);
      // Keep the processor graph alive without outputting microphone audio to speakers
      muteGain = ctx.createGain();
      muteGain.gain.value = 0;
      workletNode.connect(muteGain);
      muteGain.connect(ctx.destination);
    } else {
      // Fallback for older browsers without AudioWorklet
      const fallbackBufferSize = 4096;
      scriptNode = ctx.createScriptProcessor(fallbackBufferSize, 1, 1);
      scriptNode.onaudioprocess = (ev: AudioProcessingEvent) => {
        if (closed) return;
        const input = ev.inputBuffer.getChannelData(0);
        const resampled = downsampleLinear(input, ctx.sampleRate, 16000);
        if (resampled.length > 0) {
          onChunk(resampled);
        }
      };
      muteGain = ctx.createGain();
      muteGain.gain.value = 0;
      source.connect(scriptNode);
      scriptNode.connect(muteGain);
      muteGain.connect(ctx.destination);
    }

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch (err) {
    if (workletUrl) URL.revokeObjectURL(workletUrl);
    stream.getTracks().forEach((t) => t.stop());
    await ctx.close().catch(() => undefined);
    throw err;
  }

  return {
    analyser,
    sampleRate: ctx.sampleRate,
    stop: async () => {
      if (closed) return;
      closed = true;
      try {
        workletNode?.port.close();
        workletNode?.disconnect();
        scriptNode?.disconnect();
        muteGain?.disconnect();
        analyser.disconnect();
        source.disconnect();
      } catch {
        // Ignore teardown disconnects
      }
      if (workletUrl) {
        URL.revokeObjectURL(workletUrl);
        workletUrl = null;
      }
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close().catch(() => undefined);
    },
  };
}
