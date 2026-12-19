/**
 * 星殞弈界 — Web Audio API 動態音樂與音效合成引擎
 * 零外部音檔依賴，自動依備戰/戰鬥/Boss 階段切換動態 BGM，並提供豐富的立體合成音效。
 */

export type BgmMode = 'none' | 'prep' | 'battle' | 'boss';

export type SfxType =
  | 'uiClick'
  | 'buy'
  | 'sell'
  | 'reroll'
  | 'place'
  | 'levelUp'
  | 'starUp'
  | 'itemForge'
  | 'attackMelee'
  | 'attackRanged'
  | 'attackMagic'
  | 'crit'
  | 'skillCast'
  | 'heal'
  | 'shield'
  | 'explosion'
  | 'death'
  | 'victory'
  | 'defeat'
  | 'augment';

// 頻率對照表 (Hz)
const NOTE: Record<string, number> = {
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.00, Ab2: 103.83, A2: 110.00, Bb2: 116.54, B2: 123.47,
  C3: 130.81, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.00, G3: 196.00, A3: 220.00, Bb3: 233.08, B3: 246.94,
  C4: 261.63, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, Ab4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51,
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  public bgmVolume = 0.28;
  public sfxVolume = 0.45;
  public muted = false;

  private currentMode: BgmMode = 'none';
  private bgmTimer: number | null = null;
  private stepIndex = 0;
  private lastSfxTime: Record<string, number> = {};

  /** 在首次使用者互動時初始化 AudioContext */
  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.muted ? 0 : this.bgmVolume;
      this.bgmGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.muted ? 0 : this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.currentMode !== 'none' && this.bgmTimer === null) {
      this.startBgmLoop();
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    this.applyVolumes();
  }

  public setBgmVolume(val: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, val));
    this.applyVolumes();
  }

  public setSfxVolume(val: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, val));
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.bgmGain.gain.setTargetAtTime(this.muted ? 0 : this.bgmVolume, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, now, 0.03);
  }

  public setBgmMode(mode: BgmMode): void {
    if (this.currentMode === mode) return;
    this.currentMode = mode;
    this.stepIndex = 0;
    this.stopBgmLoop();
    if (mode !== 'none' && this.ctx) {
      this.startBgmLoop();
    }
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private startBgmLoop(): void {
    this.stopBgmLoop();
    const intervalMs = this.currentMode === 'prep' ? 420 : this.currentMode === 'boss' ? 190 : 230;
    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.bgmVolume <= 0.001) return;
      this.tickBgm();
    }, intervalMs);
  }

  private tickBgm(): void {
    if (!this.ctx || !this.bgmGain) return;
    const step = this.stepIndex++;

    if (this.currentMode === 'prep') {
      // 空靈奇幻星辰豎琴（D Lydian 調式）
      const arp = [
        NOTE.D4, NOTE.A4, NOTE.E5, NOTE.Fs5,
        NOTE.A4, NOTE.D5, NOTE.A5, NOTE.Fs5,
        NOTE.B3, NOTE.Fs4, NOTE.D5, NOTE.E5,
        NOTE.G3, NOTE.D4, NOTE.A4, NOTE.B4,
      ];
      const padRoots = [NOTE.D2, NOTE.D2, NOTE.B2, NOTE.G2];

      const freq = arp[step % arp.length];
      this.playBgmTone(freq, 'sine', 0.22, 0.65, 0.02);
      // 柔和泛音
      if (step % 2 === 0) {
        this.playBgmTone(freq * 2, 'triangle', 0.06, 0.45, 0.01);
      }
      // 每 4 拍鋪底 Pad
      if (step % 4 === 0) {
        const root = padRoots[Math.floor(step / 4) % padRoots.length];
        this.playBgmTone(root, 'triangle', 0.18, 1.6, 0.2);
        this.playBgmTone(root * 1.5, 'sine', 0.10, 1.6, 0.25);
      }
    } else if (this.currentMode === 'battle') {
      // 史詩戰鬥配樂（D 小調戰鼓 + 脈衝貝斯 + 號角弦樂）
      const bassLine = [
        NOTE.D2, NOTE.D2, NOTE.D2, NOTE.F2,
        NOTE.Bb2, NOTE.Bb2, NOTE.A2, NOTE.A2,
        NOTE.G2, NOTE.G2, NOTE.G2, NOTE.A2,
        NOTE.C2, NOTE.C2, NOTE.A2, NOTE.D2,
      ];
      const lead = [
        NOTE.D4, 0, NOTE.F4, NOTE.A4,
        NOTE.Bb4, 0, NOTE.A4, NOTE.G4,
        NOTE.F4, 0, NOTE.G4, NOTE.A4,
        NOTE.E4, 0, NOTE.A4, 0,
      ];

      // 戰鼓 Kick / Snare
      if (step % 4 === 0) this.playDrum(110, 0.35, 0.14);
      if (step % 4 === 2) this.playDrum(190, 0.18, 0.08);
      if (step % 2 === 1) this.playHiHat(0.05);

      // 低音脈衝
      const bass = bassLine[step % bassLine.length];
      this.playBgmTone(bass, 'sawtooth', 0.16, 0.18, 0.01, 380);

      // 主旋律
      const mel = lead[step % lead.length];
      if (mel > 0) {
        this.playBgmTone(mel, 'triangle', 0.18, 0.28, 0.015, 1600);
      }
    } else if (this.currentMode === 'boss') {
      // Boss 戰：緊湊雙倍戰鼓 + 史詩張力
      const bassLine = [
        NOTE.C2, NOTE.C2, NOTE.Eb3 / 2, NOTE.G2,
        NOTE.Ab2, NOTE.G2, NOTE.F2, NOTE.G2,
      ];
      const lead = [
        NOTE.C5, 0, NOTE.Eb5, NOTE.D5,
        NOTE.C5, NOTE.Bb4, NOTE.G4, 0,
        NOTE.Ab4, 0, NOTE.G4, NOTE.F4,
        NOTE.G4, 0, NOTE.D5, NOTE.C5,
      ];
      if (step % 2 === 0) this.playDrum(95, 0.40, 0.13);
      if (step % 4 === 3) this.playDrum(210, 0.22, 0.07);
      this.playHiHat(0.06);

      const bass = bassLine[step % bassLine.length];
      this.playBgmTone(bass, 'sawtooth', 0.18, 0.16, 0.01, 450);

      const mel = lead[step % lead.length];
      if (mel > 0) {
        this.playBgmTone(mel, 'sawtooth', 0.14, 0.22, 0.01, 1800);
      }
    }
  }

  private playBgmTone(
    freq: number,
    type: OscillatorType,
    vol: number,
    duration: number,
    attack = 0.02,
    filterFreq?: number
  ): void {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (filterFreq) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(this.bgmGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playDrum(startFreq: number, vol: number, duration: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + duration);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.bgmGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playHiHat(vol: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.04;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(this.bgmGain);
    noise.start(now);
  }

  /** 播放音效（具備節流保護，避免戰鬥高頻重疊破音） */
  public playSfx(type: SfxType): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.sfxVolume <= 0.001) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    const minGap = type.startsWith('attack') ? 55 : 30;
    if (this.lastSfxTime[type] && nowMs - this.lastSfxTime[type] < minGap) return;
    this.lastSfxTime[type] = nowMs;

    switch (type) {
      case 'uiClick':
        this.sfxTone(620, 740, 'sine', 0.14, 0.06);
        break;
      case 'buy':
        this.sfxTone(587, 880, 'triangle', 0.24, 0.11);
        setTimeout(() => this.sfxTone(1174, 1318, 'sine', 0.18, 0.12), 55);
        break;
      case 'sell':
        this.sfxTone(784, 523, 'sine', 0.22, 0.12);
        setTimeout(() => this.sfxTone(987, 1174, 'triangle', 0.16, 0.10), 60);
        break;
      case 'reroll':
        this.sfxTone(320, 680, 'triangle', 0.18, 0.09);
        setTimeout(() => this.sfxTone(480, 820, 'sine', 0.14, 0.08), 45);
        break;
      case 'place':
        this.sfxTone(240, 140, 'sine', 0.28, 0.10);
        this.sfxTone(480, 520, 'triangle', 0.12, 0.06);
        break;
      case 'levelUp':
        [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5, NOTE.E5].forEach((n, idx) => {
          setTimeout(() => this.sfxTone(n, n * 1.02, 'triangle', 0.24, 0.22), idx * 65);
        });
        break;
      case 'starUp':
        [NOTE.D4, NOTE.Fs4, NOTE.A4, NOTE.D5, NOTE.Fs5, NOTE.A5].forEach((n, idx) => {
          setTimeout(() => this.sfxTone(n, n * 1.01, 'sine', 0.28, 0.35), idx * 55);
        });
        break;
      case 'itemForge':
        this.sfxTone(980, 1480, 'triangle', 0.28, 0.18);
        setTimeout(() => this.sfxTone(1318, 1760, 'sine', 0.22, 0.28), 80);
        break;
      case 'attackMelee':
        this.sfxTone(280, 95, 'sawtooth', 0.14, 0.08, 700);
        break;
      case 'attackRanged':
        this.sfxTone(920, 380, 'triangle', 0.12, 0.07);
        break;
      case 'attackMagic':
        this.sfxTone(520, 860, 'sine', 0.13, 0.10);
        break;
      case 'crit':
        this.sfxTone(460, 120, 'sawtooth', 0.24, 0.14, 1400);
        this.sfxTone(880, 1320, 'triangle', 0.16, 0.10);
        break;
      case 'skillCast':
        this.sfxTone(360, 960, 'sine', 0.22, 0.24);
        setTimeout(() => this.sfxTone(720, 1240, 'triangle', 0.18, 0.20), 60);
        break;
      case 'heal':
        this.sfxTone(659, 987, 'sine', 0.18, 0.22);
        setTimeout(() => this.sfxTone(987, 1318, 'sine', 0.14, 0.24), 70);
        break;
      case 'shield':
        this.sfxTone(340, 560, 'triangle', 0.18, 0.18);
        break;
      case 'explosion':
        this.sfxNoise(0.24, 0.22, 550);
        this.sfxTone(140, 38, 'sawtooth', 0.25, 0.22, 320);
        break;
      case 'death':
        this.sfxTone(260, 75, 'sawtooth', 0.16, 0.22, 480);
        break;
      case 'victory':
        [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5, NOTE.G4, NOTE.C5].forEach((n, i) => {
          const delay = i < 4 ? i * 95 : 420 + (i - 4) * 140;
          setTimeout(() => this.sfxTone(n, n, 'triangle', 0.28, 0.35), delay);
        });
        break;
      case 'defeat':
        [NOTE.A3, NOTE.G3, NOTE.F3, NOTE.E3].forEach((n, i) => {
          setTimeout(() => this.sfxTone(n, n * 0.98, 'sawtooth', 0.20, 0.38, 650), i * 160);
        });
        break;
      case 'augment':
        [NOTE.E4, NOTE.B4, NOTE.E5, NOTE.G5].forEach((n, i) => {
          setTimeout(() => this.sfxTone(n, n * 1.01, 'sine', 0.25, 0.32), i * 75);
        });
        break;
    }
  }

  private sfxTone(
    freqStart: number,
    freqEnd: number,
    type: OscillatorType,
    vol: number,
    duration: number,
    lowpass?: number
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    if (lowpass) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lowpass;
      osc.connect(f);
      f.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private sfxNoise(vol: number, duration: number, lowpass: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.45));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }
}

export const soundEngine = new SoundEngine();
