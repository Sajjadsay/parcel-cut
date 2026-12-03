export class ReelAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private schedulerTimer: number | null = null;
  private isPlaying = false;
  private startPerfTime = 0;
  private startOffsetSec = 0;
  private nextStepIndex = 0;
  private volume = 0.45;
  private customAudioEl: HTMLAudioElement | null = null;
  private customSourceNode: MediaElementAudioSourceNode | null = null;
  private mode: 'synth_beat' | 'custom_audio' | 'muted' = 'synth_beat';

  // 100 BPM -> 16th note = 0.15s, quarter beat = 0.6s
  private readonly stepDuration = 0.15;

  // Warm modern architectural chord progression (Dm9 -> Bbmaj7 -> Fmaj7 -> C6)
  private readonly chords: number[][] = [
    [146.83, 220.0, 261.63, 329.63], // Dm9
    [116.54, 174.61, 220.0, 293.66], // Bbmaj7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [130.81, 196.0, 220.0, 293.66],  // C6
  ];

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.mode === 'muted' ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMode(
    mode: 'synth_beat' | 'custom_audio' | 'muted',
    customUrl?: string
  ): void {
    this.mode = mode;
    if (mode === 'custom_audio' && customUrl) {
      this.attachCustomAudio(customUrl);
    } else if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        mode === 'muted' ? 0 : this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.min(1, Math.max(0, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.mode === 'muted' ? 0 : this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
    if (this.customAudioEl) {
      this.customAudioEl.volume = this.mode === 'muted' ? 0 : this.volume;
    }
  }

  private attachCustomAudio(url: string): void {
    if (!this.customAudioEl) {
      this.customAudioEl = new Audio();
      this.customAudioEl.crossOrigin = 'anonymous';
      this.customAudioEl.loop = true;
    }
    if (this.customAudioEl.src !== url) {
      this.customAudioEl.src = url;
    }
    this.customAudioEl.volume = this.mode === 'muted' ? 0 : this.volume;
  }

  public start(offsetSec: number): void {
    this.stop();
    if (this.mode === 'muted') return;

    const ctx = this.ensureContext();
    this.isPlaying = true;
    this.startOffsetSec = offsetSec;
    this.startPerfTime = performance.now();

    if (this.mode === 'custom_audio' && this.customAudioEl) {
      this.customAudioEl.currentTime = offsetSec % (this.customAudioEl.duration || 60);
      this.customAudioEl.volume = this.volume;
      void this.customAudioEl.play().catch(() => {});
      return;
    }

    this.nextStepIndex = Math.floor(offsetSec / this.stepDuration);
    const scheduleAheadTime = 0.18;

    const tick = () => {
      if (!this.isPlaying || !this.ctx || !this.masterGain) return;
      const elapsed = (performance.now() - this.startPerfTime) / 1000;
      const timelinePos = this.startOffsetSec + elapsed;
      const currentAudioTime = ctx.currentTime;

      while (this.nextStepIndex * this.stepDuration < timelinePos + scheduleAheadTime) {
        const stepTimelineTime = this.nextStepIndex * this.stepDuration;
        const delta = Math.max(0, stepTimelineTime - timelinePos);
        const targetAudioTime = currentAudioTime + delta;
        this.triggerStep(this.nextStepIndex, targetAudioTime, ctx, this.masterGain);
        this.nextStepIndex++;
      }

      this.schedulerTimer = window.setTimeout(tick, 45);
    };

    tick();
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
  }

  public createExportAudioStream(
    totalDurationSec: number
  ): { stream: MediaStream; stop: () => void } | null {
    if (this.mode === 'muted') return null;

    const ctx = this.ensureContext();
    const dest = ctx.createMediaStreamDestination();
    const exportGain = ctx.createGain();
    exportGain.gain.value = this.volume;
    exportGain.connect(dest);

    if (this.mode === 'custom_audio' && this.customAudioEl) {
      try {
        if (!this.customSourceNode) {
          this.customSourceNode = ctx.createMediaElementSource(this.customAudioEl);
        }
        this.customSourceNode.connect(exportGain);
        this.customAudioEl.currentTime = 0;
        void this.customAudioEl.play().catch(() => {});
        return {
          stream: dest.stream,
          stop: () => {
            this.customAudioEl?.pause();
            try {
              this.customSourceNode?.disconnect(exportGain);
            } catch {
              // ignore disconnect error
            }
          },
        };
      } catch {
        // Fall through to synth beat if element source fails
      }
    }

    let step = 0;
    const totalSteps = Math.ceil(totalDurationSec / this.stepDuration);
    const startAudioTime = ctx.currentTime + 0.05;
    let exportTimer: number | null = null;
    let active = true;

    const pump = () => {
      if (!active) return;
      const now = ctx.currentTime;
      while (step < totalSteps && startAudioTime + step * this.stepDuration < now + 0.35) {
        this.triggerStep(step, startAudioTime + step * this.stepDuration, ctx, exportGain);
        step++;
      }
      if (step < totalSteps) {
        exportTimer = window.setTimeout(pump, 100);
      }
    };
    pump();

    return {
      stream: dest.stream,
      stop: () => {
        active = false;
        if (exportTimer !== null) clearTimeout(exportTimer);
      },
    };
  }

  private triggerStep(
    step: number,
    time: number,
    ctx: AudioContext,
    dest: AudioNode
  ): void {
    const stepInBar = step % 16;
    const barIndex = Math.floor(step / 16);
    const chord = this.chords[barIndex % this.chords.length];

    // Kick on beat 1 and syncopated 7, 9
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 8) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(108, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
      gain.gain.setValueAtTime(stepInBar === 0 ? 0.55 : 0.32, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + 0.24);
    }

    // Soft snare/rim click on beats 2 & 4 (steps 4 and 12)
    if (stepInBar === 4 || stepInBar === 12) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(380, time);
      osc.frequency.exponentialRampToValueAtTime(140, time + 0.05);
      gain.gain.setValueAtTime(0.16, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.07);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + 0.08);
    }

    // Crisp subtle offbeat shaker/hi-hat
    if (stepInBar % 2 === 1) {
      const bufferSize = Math.floor(ctx.sampleRate * 0.03);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(6500, time);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(stepInBar % 4 === 2 ? 0.07 : 0.04, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.03);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      noise.start(time);
    }

    // Warm electric piano chord swell on bar downbeat
    if (stepInBar === 0) {
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1150, time);

        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.085, time + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.004, time + 2.2);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        osc.start(time);
        osc.stop(time + 2.25);
      });
    }

    // Subtle harmonic pluck accent on step 10
    if (stepInBar === 10) {
      const note = chord[2] * 2;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note, time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.055, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.45);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + 0.5);
    }
  }
}
