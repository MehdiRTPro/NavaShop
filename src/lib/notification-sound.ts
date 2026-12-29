export type NotificationSoundType = 'order_created' | 'comment_created';

const STORAGE_KEY = 'novashop_sound_alerts';

let sharedAudioContext: AudioContext | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new Ctor();
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

export function isSoundAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'off') return false;
    return true;
  } catch {
    return true;
  }
}

export function setSoundAlertsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function unlockNotificationAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore autoplay restriction errors
  }
}

interface ToneNote {
  freq: number;
  offset: number;
  duration: number;
  gain: number;
  wave: OscillatorType;
}

const CHIME_NOTES: Record<NotificationSoundType, ToneNote[]> = {
  // Ascending warm major triad (C5 -> E5 -> G5) for new orders
  order_created: [
    { freq: 523.25, offset: 0.0, duration: 0.24, gain: 0.14, wave: 'sine' },
    { freq: 659.25, offset: 0.11, duration: 0.28, gain: 0.16, wave: 'sine' },
    { freq: 783.99, offset: 0.22, duration: 0.42, gain: 0.15, wave: 'triangle' },
  ],
  // Gentle 2-note bell ping (A4 -> D5) for new blog comments
  comment_created: [
    { freq: 440.0, offset: 0.0, duration: 0.22, gain: 0.11, wave: 'sine' },
    { freq: 587.33, offset: 0.12, duration: 0.34, gain: 0.12, wave: 'sine' },
  ],
};

export function playNotificationChime(
  type: NotificationSoundType,
  options?: { force?: boolean },
): boolean {
  if (!options?.force && !isSoundAlertsEnabled()) return false;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }
    const baseTime = ctx.currentTime + 0.01;
    const notes = CHIME_NOTES[type];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.wave;
      osc.frequency.setValueAtTime(note.freq, baseTime + note.offset);

      gain.gain.setValueAtTime(0.0001, baseTime + note.offset);
      gain.gain.linearRampToValueAtTime(note.gain, baseTime + note.offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, baseTime + note.offset + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(baseTime + note.offset);
      osc.stop(baseTime + note.offset + note.duration + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

export function resetNotificationAudioForTests(): void {
  sharedAudioContext = null;
}
