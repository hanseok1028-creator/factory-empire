/**
 * Web Audio 기반 사운드 매니저 (외부 음원 파일 없이 합성)
 * - 공장 기계 가동 저음 험(hum): 기계가 가동 중일 때만
 * - UI 클릭·선택·토스트 효과음
 * - 브라우저 자동재생 정책 때문에 첫 사용자 제스처 이후에 AudioContext를 만든다.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private humGain: GainNode | null = null;
  private humOsc1: OscillatorNode | null = null;
  private humOsc2: OscillatorNode | null = null;
  private enabled = true;
  private runningTarget = 0;

  get started(): boolean {
    return this.ctx !== null;
  }

  get state(): string {
    return this.ctx ? this.ctx.state : "uninitialized";
  }

  /** 첫 사용자 제스처에서 호출. 사운드가 꺼져 있으면 AudioContext를 만들지 않는다. */
  ensureStarted(): void {
    if (!this.enabled) return;
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
      return;
    }
    try {
      const AC: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.5 : 0;
      master.connect(ctx.destination);

      // 기계 험: 52Hz 톱니 + 104Hz 삼각 → 저역 통과 필터
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 180;
      filter.Q.value = 0.7;
      const humGain = ctx.createGain();
      humGain.gain.value = 0;
      filter.connect(humGain);
      humGain.connect(master);

      const osc1 = ctx.createOscillator();
      osc1.type = "sawtooth";
      osc1.frequency.value = 52;
      const g1 = ctx.createGain();
      g1.gain.value = 0.6;
      osc1.connect(g1);
      g1.connect(filter);
      osc1.start();

      const osc2 = ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.value = 104.5;
      const g2 = ctx.createGain();
      g2.gain.value = 0.35;
      osc2.connect(g2);
      g2.connect(filter);
      osc2.start();

      this.ctx = ctx;
      this.master = master;
      this.humGain = humGain;
      this.humOsc1 = osc1;
      this.humOsc2 = osc2;
      this.applyHum();
    } catch {
      // 오디오를 쓸 수 없는 환경은 조용히 무시
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) this.ensureStarted();
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.03);
      if (on && this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    }
  }

  /** 가동 중인 기계 수 (0~2) → 험 음량 조절 */
  setRunningMachines(count: number): void {
    this.runningTarget = Math.max(0, Math.min(2, count));
    this.applyHum();
  }

  private applyHum(): void {
    if (!this.ctx || !this.humGain) return;
    const target = this.runningTarget === 0 ? 0 : 0.03 + 0.03 * (this.runningTarget - 1);
    this.humGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  private blip(freq: number, duration: number, type: OscillatorType = "triangle", volume = 0.12): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    try {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(g);
      g.connect(this.master);
      osc.start();
      osc.stop(ctx.currentTime + duration + 0.02);
    } catch {
      // ignore
    }
  }

  playClick(): void {
    this.blip(720, 0.07, "triangle", 0.1);
  }

  playSelect(): void {
    this.blip(520, 0.08, "sine", 0.12);
    window.setTimeout(() => this.blip(780, 0.09, "sine", 0.1), 55);
  }

  playSuccess(): void {
    this.blip(660, 0.09, "triangle", 0.11);
    window.setTimeout(() => this.blip(990, 0.14, "triangle", 0.11), 80);
  }

  playError(): void {
    this.blip(220, 0.18, "sawtooth", 0.09);
  }

  getDebug(): { started: boolean; state: string; enabled: boolean; running: number } {
    return { started: this.started, state: this.state, enabled: this.enabled, running: this.runningTarget };
  }

  dispose(): void {
    try {
      this.humOsc1?.stop();
      this.humOsc2?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.master = null;
    this.humGain = null;
    this.humOsc1 = null;
    this.humOsc2 = null;
  }
}
