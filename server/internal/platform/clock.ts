export interface Clock {
  now(): Date;
  nowIso(): string;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
  nowIso(): string {
    return new Date().toISOString();
  }
}

export class FixedClock implements Clock {
  private current: Date;
  constructor(initial: Date | string) {
    this.current = typeof initial === 'string' ? new Date(initial) : new Date(initial.getTime());
  }
  now(): Date {
    return new Date(this.current.getTime());
  }
  nowIso(): string {
    return this.current.toISOString();
  }
  advanceMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
  set(d: Date | string): void {
    this.current = typeof d === 'string' ? new Date(d) : new Date(d.getTime());
  }
}
