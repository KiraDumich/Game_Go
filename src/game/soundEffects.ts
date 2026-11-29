/**
 * Процедурные звуковые эффекты гонки на Web Audio API (без внешних аудиофайлов и библиотек):
 * — ускорение (нитро): поджиг + турбинный разгон;
 * — торможение: непрерывный визг шин и трение об асфальт, зависящие от скорости;
 * — столкновения: раздельные удары для конуса, машины, тяжёлого препятствия и финальной аварии.
 */

export type CollisionSoundKind = 'cone' | 'car' | 'heavy';

const MUTE_STORAGE_KEY = 'pixel-racing-sfx-muted';
const MASTER_VOLUME = 0.42;
const NOISE_BUFFER_SECONDS = 1.5;

const NITRO_VOLUME = 0.32;
const NITRO_FADE_OUT_SEC = 0.14;
const NITRO_STOP_FADE_SEC = 0.05;

const BRAKE_MAX_VOLUME = 0.22;
const BRAKE_MIN_RATIO = 0.08;
const BRAKE_RAMP_SEC = 0.055;
const BRAKE_STOP_FADE_SEC = 0.065;

const COLLISION_VOLUMES: Record<CollisionSoundKind, number> = {
  cone: 0.36,
  car: 0.5,
  heavy: 0.58,
};

const FATAL_STALL_DURATION_SEC = 0.58;

type AudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

type ActiveNitro = {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
  cleanupTimer: number;
};

type ActiveBrake = {
  gain: GainNode;
  hissFilter: BiquadFilterNode;
  squealFilter: BiquadFilterNode;
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  sources: AudioScheduledSourceNode[];
};

function loadMutedState(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMutedState(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Игнорируем ошибку, если localStorage недоступен (например, в приватном режиме)
  }
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    channel[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function safeStopSource(source: AudioScheduledSourceNode, atTime?: number): void {
  try {
    if (atTime !== undefined) source.stop(atTime);
    else source.stop();
  } catch {
    // Узел уже остановлен
  }
}

class RaceSoundEffects {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = loadMutedState();

  private activeNitro: ActiveNitro | null = null;
  private activeBrake: ActiveBrake | null = null;
  private brakeStopTimer: number | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMuted(): boolean {
    this.muted = !this.muted;
    saveMutedState(this.muted);

    if (this.muted) {
      this.stopAllLoops();
    } else {
      this.unlock();
    }

    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.02);
    }

    return this.muted;
  }

  /** Инициализирует и разблокирует AudioContext после первого действия игрока (клик/клавиша). */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  /** Звук ускорения (нитро): короткий поджиг + турбинный свист и рёв разгона на время буста. */
  public playNitroBoost(durationMs: number): void {
    if (this.muted) return;
    const ctx = this.readyContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    this.stopNitro();

    const now = ctx.currentTime;
    const durationSec = Math.max(0.25, durationMs / 1000);
    const fadeStart = now + Math.max(0.12, durationSec - NITRO_FADE_OUT_SEC);
    const endTime = now + durationSec;

    const groupGain = ctx.createGain();
    groupGain.gain.setValueAtTime(0.0001, now);
    groupGain.gain.exponentialRampToValueAtTime(NITRO_VOLUME, now + 0.035);
    groupGain.gain.setValueAtTime(NITRO_VOLUME * 0.9, fadeStart);
    groupGain.gain.exponentialRampToValueAtTime(0.0001, endTime);
    groupGain.connect(this.masterGain);

    // 1. Яркий аркадный импульс поджига в момент активации
    const igniteOsc = ctx.createOscillator();
    const igniteGain = ctx.createGain();
    igniteOsc.type = 'triangle';
    igniteOsc.frequency.setValueAtTime(420, now);
    igniteOsc.frequency.exponentialRampToValueAtTime(940, now + 0.085);
    igniteGain.gain.setValueAtTime(0.42, now);
    igniteGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    igniteOsc.connect(igniteGain).connect(groupGain);
    igniteOsc.start(now);
    igniteOsc.stop(now + 0.12);

    // 2. Поток пламени и турбины (фильтрованный шум с подъёмом частоты)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.Q.setValueAtTime(2.2, now);
    noiseFilter.frequency.setValueAtTime(360, now);
    noiseFilter.frequency.exponentialRampToValueAtTime(1850, now + 0.24);
    noiseFilter.frequency.exponentialRampToValueAtTime(920, endTime);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.65, now);
    noise.connect(noiseFilter).connect(noiseGain).connect(groupGain);
    noise.start(now);
    noise.stop(endTime + 0.02);

    // 3. Плотный рывок двигателя (пилообразная волна через мягкий lowpass)
    const engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.setValueAtTime(98, now);
    engineOsc.frequency.exponentialRampToValueAtTime(285, now + 0.28);
    engineOsc.frequency.exponentialRampToValueAtTime(220, endTime);
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.setValueAtTime(960, now);
    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0.38, now);
    engineOsc.connect(engineFilter).connect(engineGain).connect(groupGain);
    engineOsc.start(now);
    engineOsc.stop(endTime + 0.02);

    const sources: AudioScheduledSourceNode[] = [igniteOsc, noise, engineOsc];
    const cleanupTimer = window.setTimeout(() => {
      if (this.activeNitro?.gain === groupGain) {
        groupGain.disconnect();
        this.activeNitro = null;
      }
    }, Math.ceil((durationSec + 0.08) * 1000));

    this.activeNitro = { gain: groupGain, sources, cleanupTimer };
  }

  /** Плавно обрывает звук нитро (при ударе, паузе, финише или выходе со сцены). */
  public stopNitro(): void {
    const active = this.activeNitro;
    if (!active) return;
    this.activeNitro = null;
    window.clearTimeout(active.cleanupTimer);

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    active.gain.gain.cancelScheduledValues(now);
    active.gain.gain.setValueAtTime(Math.max(0.0001, active.gain.gain.value), now);
    active.gain.gain.exponentialRampToValueAtTime(0.0001, now + NITRO_STOP_FADE_SEC);

    for (const source of active.sources) {
      safeStopSource(source, now + NITRO_STOP_FADE_SEC + 0.01);
    }
    window.setTimeout(() => active.gain.disconnect(), Math.ceil((NITRO_STOP_FADE_SEC + 0.05) * 1000));
  }

  /**
   * Обновляет непрерывный звук торможения: чем выше скорость, тем выше тон и громкость визга шин.
   * Вызывается каждый кадр в updateSpeed().
   */
  public updateBraking(isBraking: boolean, speedRatio: number): void {
    const clampedRatio = Math.max(0, Math.min(1, speedRatio));
    if (!isBraking || this.muted || clampedRatio <= BRAKE_MIN_RATIO) {
      this.stopBraking();
      return;
    }

    const ctx = this.readyContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    if (this.brakeStopTimer !== null) {
      window.clearTimeout(this.brakeStopTimer);
      this.brakeStopTimer = null;
    }

    const brake = this.ensureBrakeLoop(ctx);
    if (!brake) return;

    const now = ctx.currentTime;
    const targetGain = BRAKE_MAX_VOLUME * (0.28 + 0.72 * clampedRatio);
    brake.gain.gain.setTargetAtTime(targetGain, now, BRAKE_RAMP_SEC);
    brake.hissFilter.frequency.setTargetAtTime(1250 + clampedRatio * 950, now, BRAKE_RAMP_SEC);
    brake.squealFilter.frequency.setTargetAtTime(1100 + clampedRatio * 620, now, BRAKE_RAMP_SEC);
    brake.oscA.frequency.setTargetAtTime(740 + clampedRatio * 410, now, BRAKE_RAMP_SEC);
    brake.oscB.frequency.setTargetAtTime(935 + clampedRatio * 475, now, BRAKE_RAMP_SEC);
  }

  /** Плавно гасит и освобождает звук торможения. */
  public stopBraking(): void {
    const active = this.activeBrake;
    if (!active || this.brakeStopTimer !== null) return;

    if (!this.ctx) {
      this.activeBrake = null;
      return;
    }

    const now = this.ctx.currentTime;
    active.gain.gain.cancelScheduledValues(now);
    active.gain.gain.setTargetAtTime(0.0001, now, BRAKE_STOP_FADE_SEC * 0.45);

    this.brakeStopTimer = window.setTimeout(() => {
      this.brakeStopTimer = null;
      if (this.activeBrake !== active) return;
      this.activeBrake = null;
      for (const source of active.sources) {
        safeStopSource(source);
      }
      active.gain.disconnect();
    }, Math.ceil((BRAKE_STOP_FADE_SEC + 0.04) * 1000));
  }

  /**
   * Звук столкновения:
   * — cone: упругий глухой удар пластикового конуса;
   * — car: плотный удар с металлическим скрежетом;
   * — heavy: тяжёлый глухой удар о барьер/технику дорожных работ;
   * — isFatal: добавляет эффект финальной аварии (затухание мотора и тяжёлый хруст).
   */
  public playCollision(kind: CollisionSoundKind, isFatal: boolean): void {
    if (this.muted) return;
    const ctx = this.readyContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const volume = COLLISION_VOLUMES[kind];

    const groupGain = ctx.createGain();
    groupGain.gain.setValueAtTime(volume, now);
    groupGain.connect(this.masterGain);

    // 1. Низкочастотный удар корпуса
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    const thumpDuration = kind === 'cone' ? 0.14 : kind === 'car' ? 0.24 : 0.31;
    const startFreq = kind === 'cone' ? 235 : kind === 'car' ? 155 : 118;
    const endFreq = kind === 'cone' ? 68 : kind === 'car' ? 38 : 30;
    thumpOsc.type = kind === 'cone' ? 'triangle' : 'sine';
    thumpOsc.frequency.setValueAtTime(startFreq, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(endFreq, now + thumpDuration);
    thumpGain.gain.setValueAtTime(0.9, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + thumpDuration);
    thumpOsc.connect(thumpGain).connect(groupGain);
    thumpOsc.start(now);
    thumpOsc.stop(now + thumpDuration + 0.02);

    // 2. Хруст / скрежет столкновения (фильтрованный шумовой всплеск)
    const crunch = ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;
    const crunchDuration = kind === 'cone' ? 0.12 : kind === 'car' ? 0.27 : 0.35;
    const crunchFilter = ctx.createBiquadFilter();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.setValueAtTime(kind === 'cone' ? 980 : kind === 'car' ? 680 : 440, now);
    crunchFilter.Q.setValueAtTime(kind === 'cone' ? 1.5 : 0.9, now);
    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(kind === 'cone' ? 0.45 : 0.8, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.0001, now + crunchDuration);
    crunch.connect(crunchFilter).connect(crunchGain).connect(groupGain);
    crunch.start(now);
    crunch.stop(now + crunchDuration + 0.02);

    // 3. Металлический лязг для машин и тяжёлых ограждений
    if (kind !== 'cone') {
      const clangOsc = ctx.createOscillator();
      clangOsc.type = 'sawtooth';
      clangOsc.frequency.setValueAtTime(kind === 'car' ? 360 : 250, now);
      clangOsc.frequency.exponentialRampToValueAtTime(kind === 'car' ? 135 : 95, now + 0.18);
      const clangFilter = ctx.createBiquadFilter();
      clangFilter.type = 'bandpass';
      clangFilter.frequency.setValueAtTime(1250, now);
      clangFilter.Q.setValueAtTime(2.6, now);
      const clangGain = ctx.createGain();
      clangGain.gain.setValueAtTime(0.36, now);
      clangGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      clangOsc.connect(clangFilter).connect(clangGain).connect(groupGain);
      clangOsc.start(now);
      clangOsc.stop(now + 0.2);
    }

    // 4. Финальная авария (0 жизней): тяжёлое затухание мотора
    if (isFatal) {
      const stallOsc = ctx.createOscillator();
      stallOsc.type = 'sawtooth';
      stallOsc.frequency.setValueAtTime(185, now + 0.04);
      stallOsc.frequency.exponentialRampToValueAtTime(34, now + FATAL_STALL_DURATION_SEC);
      const stallFilter = ctx.createBiquadFilter();
      stallFilter.type = 'lowpass';
      stallFilter.frequency.setValueAtTime(640, now + 0.04);
      stallFilter.frequency.exponentialRampToValueAtTime(130, now + FATAL_STALL_DURATION_SEC);
      const stallGain = ctx.createGain();
      stallGain.gain.setValueAtTime(0.0001, now);
      stallGain.gain.linearRampToValueAtTime(0.55, now + 0.06);
      stallGain.gain.exponentialRampToValueAtTime(0.0001, now + FATAL_STALL_DURATION_SEC);
      stallOsc.connect(stallFilter).connect(stallGain).connect(groupGain);
      stallOsc.start(now);
      stallOsc.stop(now + FATAL_STALL_DURATION_SEC + 0.03);
    }

    const totalSec = isFatal ? FATAL_STALL_DURATION_SEC + 0.08 : crunchDuration + 0.08;
    window.setTimeout(() => groupGain.disconnect(), Math.ceil(totalSec * 1000));
  }

  /** Останавливает все зацикленные звуки (пауза, финиш, авария, смена сцены). */
  public stopAllLoops(): void {
    this.stopNitro();
    this.stopBraking();
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : MASTER_VOLUME, ctx.currentTime);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private readyContext(): AudioContext | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  }

  private ensureBrakeLoop(ctx: AudioContext): ActiveBrake | null {
    if (this.activeBrake) return this.activeBrake;
    if (!this.masterGain || !this.noiseBuffer) return null;

    const now = ctx.currentTime;
    const groupGain = ctx.createGain();
    groupGain.gain.setValueAtTime(0.0001, now);
    groupGain.connect(this.masterGain);

    // Шум трения шин об асфальт
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    hiss.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.Q.setValueAtTime(2.8, now);
    hissFilter.frequency.setValueAtTime(1600, now);
    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.52, now);
    hiss.connect(hissFilter).connect(hissGain).connect(groupGain);

    // Две слегка расстроенные волны для характерного аркадного визга резины
    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.setValueAtTime(940, now);

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(1160, now);

    const squealFilter = ctx.createBiquadFilter();
    squealFilter.type = 'bandpass';
    squealFilter.Q.setValueAtTime(4.8, now);
    squealFilter.frequency.setValueAtTime(1400, now);

    const squealGain = ctx.createGain();
    squealGain.gain.setValueAtTime(0.24, now);

    oscA.connect(squealFilter);
    oscB.connect(squealFilter);
    squealFilter.connect(squealGain).connect(groupGain);

    hiss.start(now);
    oscA.start(now);
    oscB.start(now);

    this.activeBrake = {
      gain: groupGain,
      hissFilter,
      squealFilter,
      oscA,
      oscB,
      sources: [hiss, oscA, oscB],
    };
    return this.activeBrake;
  }
}

export const raceSfx = new RaceSoundEffects();
