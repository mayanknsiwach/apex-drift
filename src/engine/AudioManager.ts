import type { CarState, PropKind, RunPhase, SurfaceAudioType, SurfaceType } from '../types/game'

const MUTE_STORAGE_KEY = 'apex_drift_muted'
const DEFAULT_MASTER_GAIN = 0.55

const SURFACE_DRIFT_FILTER: Record<
  SurfaceAudioType,
  { freq: number; q: number; gainScale: number }
> = {
  LIMESTONE: { freq: 1180, q: 2.3, gainScale: 1.0 },
  DIRT: { freq: 520, q: 1.05, gainScale: 1.25 },
  ASPHALT: { freq: 1520, q: 3.1, gainScale: 1.08 },
  ICE: { freq: 2550, q: 1.85, gainScale: 0.95 },
}

const PENTATONIC_FREQS = [523.25, 587.33, 783.99, 1046.5] // C5, D5, G5, C6

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

export function surfaceIdToAudioType(id: SurfaceType): SurfaceAudioType {
  return id
}

export class AudioManager {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private noiseBuffer: AudioBuffer | null = null

  // Continuous engine loop nodes
  private engineOscA: OscillatorNode | null = null
  private engineOscB: OscillatorNode | null = null
  private engineFilter: BiquadFilterNode | null = null
  private engineGain: GainNode | null = null
  private turboOsc: OscillatorNode | null = null
  private turboGain: GainNode | null = null

  // Continuous drift slide noise loop nodes
  private driftNoiseSource: AudioBufferSourceNode | null = null
  private driftFilter: BiquadFilterNode | null = null
  private driftGain: GainNode | null = null

  private surfaceType: SurfaceAudioType = 'LIMESTONE'
  private muted: boolean
  private paused = false
  private lastScrapeMs = 0
  private disposed = false

  constructor() {
    this.muted = this.loadMutePref()
    window.addEventListener('pointerdown', this.handleFirstGesture, {
      capture: true,
      passive: true,
    })
    window.addEventListener('touchstart', this.handleFirstGesture, {
      capture: true,
      passive: true,
    })
    window.addEventListener('keydown', this.handleFirstGesture, {
      capture: true,
    })
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
  }

  private loadMutePref(): boolean {
    try {
      return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  }

  private saveMutePref(muted: boolean): void {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0')
    } catch {
      // Ignore storage errors in restricted iframes
    }
  }

  public isMuted(): boolean {
    return this.muted
  }

  public getContextState(): 'uninitialized' | AudioContextState {
    return this.ctx ? this.ctx.state : 'uninitialized'
  }

  public setMuted(muted: boolean): void {
    this.muted = muted
    this.saveMutePref(muted)
    this.syncMasterGain()
  }

  public setPaused(paused: boolean): void {
    this.paused = paused
    this.syncMasterGain()
    if (this.ctx) {
      if (paused && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {})
      } else if (!paused && !document.hidden && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
    }
  }

  private syncMasterGain(): void {
    if (this.ctx && this.masterGain) {
      const target =
        this.muted || this.paused || document.hidden ? 0 : DEFAULT_MASTER_GAIN
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03)
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted)
    return this.muted
  }

  public setSurfaceType(surface: SurfaceAudioType): void {
    this.surfaceType = surface
    if (this.ctx && this.driftFilter) {
      const cfg = SURFACE_DRIFT_FILTER[surface]
      this.driftFilter.frequency.setTargetAtTime(cfg.freq, this.ctx.currentTime, 0.06)
      this.driftFilter.Q.setTargetAtTime(cfg.q, this.ctx.currentTime, 0.06)
    }
  }

  private handleFirstGesture = (): void => {
    if (this.disposed) return
    this.unlock()
  }

  public unlock(): void {
    if (this.disposed) return
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioCtx) return

      try {
        this.ctx = new AudioCtx()
        this.buildAudioGraph(this.ctx)
      } catch {
        this.ctx = null
        return
      }
    }

    if (this.ctx && this.ctx.state === 'suspended' && !document.hidden) {
      this.ctx.resume().catch(() => {})
    }
  }

  private handleVisibilityChange = (): void => {
    if (!this.ctx) return
    if (document.hidden) {
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02)
      }
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {})
      }
    } else {
      if (!this.paused && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      this.syncMasterGain()
    }
  }

  private buildAudioGraph(ctx: AudioContext): void {
    // Master Bus: DynamicsCompressorNode -> masterGain -> destination
    this.compressor = ctx.createDynamicsCompressor()
    this.compressor.threshold.value = -14
    this.compressor.knee.value = 12
    this.compressor.ratio.value = 4
    this.compressor.attack.value = 0.004
    this.compressor.release.value = 0.15

    this.masterGain = ctx.createGain()
    this.masterGain.gain.value = this.muted || document.hidden ? 0 : DEFAULT_MASTER_GAIN

    this.compressor.connect(this.masterGain)
    this.masterGain.connect(ctx.destination)

    // Precompute reusable 2-second white noise buffer
    const sampleRate = ctx.sampleRate
    const length = sampleRate * 2
    this.noiseBuffer = ctx.createBuffer(1, length, sampleRate)
    const data = this.noiseBuffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }

    // 1. Warm Rally Engine (dual detuned sawtooth + triangle -> warm lowpass)
    this.engineOscA = ctx.createOscillator()
    this.engineOscA.type = 'sawtooth'
    this.engineOscA.frequency.value = 48

    this.engineOscB = ctx.createOscillator()
    this.engineOscB.type = 'triangle'
    this.engineOscB.frequency.value = 48
    this.engineOscB.detune.value = 8

    this.engineFilter = ctx.createBiquadFilter()
    this.engineFilter.type = 'lowpass'
    this.engineFilter.frequency.value = 340
    this.engineFilter.Q.value = 1.6

    this.engineGain = ctx.createGain()
    this.engineGain.gain.value = 0.0

    this.engineOscA.connect(this.engineFilter)
    this.engineOscB.connect(this.engineFilter)
    this.engineFilter.connect(this.engineGain)
    this.engineGain.connect(this.compressor)

    // Subtle turbo spool whine
    this.turboOsc = ctx.createOscillator()
    this.turboOsc.type = 'sine'
    this.turboOsc.frequency.value = 440
    this.turboGain = ctx.createGain()
    this.turboGain.gain.value = 0.0
    this.turboOsc.connect(this.turboGain)
    this.turboGain.connect(this.compressor)

    this.engineOscA.start()
    this.engineOscB.start()
    this.turboOsc.start()

    // 2. Dynamic Tire Drift Screech / Slide (bandpass white noise)
    this.driftNoiseSource = ctx.createBufferSource()
    this.driftNoiseSource.buffer = this.noiseBuffer
    this.driftNoiseSource.loop = true

    const surfCfg = SURFACE_DRIFT_FILTER[this.surfaceType]
    this.driftFilter = ctx.createBiquadFilter()
    this.driftFilter.type = 'bandpass'
    this.driftFilter.frequency.value = surfCfg.freq
    this.driftFilter.Q.value = surfCfg.q

    this.driftGain = ctx.createGain()
    this.driftGain.gain.value = 0.0

    this.driftNoiseSource.connect(this.driftFilter)
    this.driftFilter.connect(this.driftGain)
    this.driftGain.connect(this.compressor)
    this.driftNoiseSource.start()
  }

  public updateContinuous(state: CarState, phase: RunPhase): void {
    if (!this.ctx || !this.engineOscA || !this.engineOscB || !this.engineFilter || !this.engineGain) {
      return
    }
    if (this.ctx.state !== 'running') return

    const now = this.ctx.currentTime
    if (this.paused) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.02)
      if (this.driftGain) this.driftGain.gain.setTargetAtTime(0, now, 0.02)
      if (this.turboGain) this.turboGain.gain.setTargetAtTime(0, now, 0.02)
      return
    }
    const isRacing = phase === 'RACING' && state.respawnTimer <= 0
    const speedNorm = clamp(state.speed / 46, 0, 1)

    // Warm Rally Engine pitch & low-pass cutoff modulation
    const airRev = !state.isGrounded && isRacing ? 22 : 0
    const boostPitch = state.isBoosting && isRacing ? 18 : 0
    const baseFreq = isRacing
      ? 48 + speedNorm * 82 + airRev + boostPitch
      : 42

    this.engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.06)
    this.engineOscB.frequency.setTargetAtTime(baseFreq * 1.005, now, 0.06)

    const filterFreq = isRacing
      ? 320 + speedNorm * 980 + (state.isBoosting ? 140 : 0)
      : 280
    this.engineFilter.frequency.setTargetAtTime(filterFreq, now, 0.07)

    const targetEngineVol =
      phase === 'TITLE' || phase === 'GARAGE'
        ? 0.025
        : phase === 'FINISHED'
          ? 0.045
          : state.respawnTimer > 0
            ? 0.02
            : 0.08 + speedNorm * 0.06
    this.engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.08)

    // Turbo spool whine
    if (this.turboOsc && this.turboGain) {
      const turboTargetGain = isRacing && state.isBoosting ? 0.032 : 0
      const turboFreq = 460 + speedNorm * 340
      this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.06)
      this.turboGain.gain.setTargetAtTime(turboTargetGain, now, 0.05)
    }

    // Dynamic Tire Drift Screech / Slide
    if (this.driftGain && this.driftFilter) {
      const slideCondition =
        isRacing &&
        state.isGrounded &&
        state.speed > 12 &&
        (Math.abs(state.visualDriftAngle) > 0.14 || Math.abs(state.lateralSpeed) > 2.2)

      const surfCfg = SURFACE_DRIFT_FILTER[this.surfaceType]
      let targetDriftGain = 0
      if (slideCondition) {
        const slipStrength = clamp(
          Math.max(Math.abs(state.visualDriftAngle) / 0.52, Math.abs(state.lateralSpeed) / 14),
          0.15,
          1.0,
        )
        targetDriftGain = slipStrength * (0.05 + speedNorm * 0.09) * surfCfg.gainScale
        const pitchMod = surfCfg.freq * (0.88 + speedNorm * 0.25)
        this.driftFilter.frequency.setTargetAtTime(pitchMod, now, 0.06)
      }
      this.driftGain.gain.setTargetAtTime(targetDriftGain, now, 0.05)
    }
  }

  public playBoostStart(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    // Punchy low sub-thump
    const subOsc = ctx.createOscillator()
    const subGain = ctx.createGain()
    subOsc.type = 'sine'
    subOsc.frequency.setValueAtTime(135, now)
    subOsc.frequency.exponentialRampToValueAtTime(42, now + 0.18)
    subGain.gain.setValueAtTime(0.32, now)
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2)
    subOsc.connect(subGain)
    subGain.connect(this.compressor)
    subOsc.start(now)
    subOsc.stop(now + 0.21)

    // Rising filtered air whoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 1.8
      filter.frequency.setValueAtTime(340, now)
      filter.frequency.exponentialRampToValueAtTime(1900, now + 0.3)

      const nGain = ctx.createGain()
      nGain.gain.setValueAtTime(0.01, now)
      nGain.gain.linearRampToValueAtTime(0.24, now + 0.06)
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34)

      noise.connect(filter)
      filter.connect(nGain)
      nGain.connect(this.compressor)
      noise.start(now)
      noise.stop(now + 0.35)
    }
  }

  public playConeHit(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    // Hollow plastic thwack/pop
    const popOsc = ctx.createOscillator()
    const popGain = ctx.createGain()
    popOsc.type = 'triangle'
    popOsc.frequency.setValueAtTime(260, now)
    popOsc.frequency.exponentialRampToValueAtTime(98, now + 0.09)
    popGain.gain.setValueAtTime(0.28, now)
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
    popOsc.connect(popGain)
    popGain.connect(this.compressor)
    popOsc.start(now)
    popOsc.stop(now + 0.11)

    // Crisp bright +15% BOOST chime
    const chimeOsc = ctx.createOscillator()
    const chimeGain = ctx.createGain()
    chimeOsc.type = 'sine'
    chimeOsc.frequency.setValueAtTime(880, now + 0.02)
    chimeOsc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.11)
    chimeGain.gain.setValueAtTime(0.001, now)
    chimeGain.gain.linearRampToValueAtTime(0.18, now + 0.03)
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
    chimeOsc.connect(chimeGain)
    chimeGain.connect(this.compressor)
    chimeOsc.start(now)
    chimeOsc.stop(now + 0.25)
  }

  public playCoinCollect(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    const notes = [1046.5, 1567.98] // C6 -> G6 sparkling chime
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.05
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(notes[i], t0)
      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.linearRampToValueAtTime(0.15, t0 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18)
      osc.connect(gain)
      gain.connect(this.compressor)
      osc.start(t0)
      osc.stop(t0 + 0.19)
    }
  }

  public playDriftComboUp(level: number): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime
    const idx = clamp(level - 1, 0, PENTATONIC_FREQS.length - 1)
    const freq = PENTATONIC_FREQS[idx]

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, now)
    const peak = level <= 1 ? 0.075 : 0.17
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(peak, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26)
    osc.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.27)
  }

  public playWallScrape(intensity: number): void {
    const nowMs = performance.now()
    if (nowMs - this.lastScrapeMs < 110) return
    this.lastScrapeMs = nowMs

    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor || !this.noiseBuffer) return
    const now = ctx.currentTime
    const scaled = clamp(intensity, 0.2, 1.0)

    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1850, now)
    filter.Q.value = 3.2

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.16 * scaled, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(this.compressor)
    noise.start(now, Math.random() * 1.2, 0.1)
  }

  public playJumpLaunch(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor || !this.noiseBuffer) return
    const now = ctx.currentTime

    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.5
    filter.frequency.setValueAtTime(280, now)
    filter.frequency.exponentialRampToValueAtTime(1150, now + 0.25)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.01, now)
    gain.gain.linearRampToValueAtTime(0.2, now + 0.05)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(this.compressor)
    noise.start(now)
    noise.stop(now + 0.29)
  }

  public playLanding(impactSpeed: number): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime
    const strength = clamp(impactSpeed / 16, 0.25, 1.0)

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(115, now)
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16)
    gain.gain.setValueAtTime(0.35 * strength, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)

    osc.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.19)
  }

  public playWaterSplash(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    // Low-pass swept splash burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(1600, now)
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.42)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.34, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44)

      noise.connect(filter)
      filter.connect(gain)
      gain.connect(this.compressor)
      noise.start(now)
      noise.stop(now + 0.45)
    }

    // Playful bubbly droplets
    const drops = [540, 720, 460]
    for (let i = 0; i < drops.length; i++) {
      const t0 = now + i * 0.055
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(drops[i], t0)
      osc.frequency.exponentialRampToValueAtTime(drops[i] * 0.48, t0 + 0.1)
      gain.gain.setValueAtTime(0.14, t0)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11)
      osc.connect(gain)
      gain.connect(this.compressor)
      osc.start(t0)
      osc.stop(t0 + 0.12)
    }
  }

  public playFinishFanfare(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime
    // Sunlit 3-note major-chord victory arpeggio (C5 -> E5 -> G5)
    const notes = [523.25, 659.25, 783.99]
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.095
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(notes[i], t0)
      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.linearRampToValueAtTime(i === 2 ? 0.22 : 0.16, t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + (i === 2 ? 0.48 : 0.28))
      osc.connect(gain)
      gain.connect(this.compressor)
      osc.start(t0)
      osc.stop(t0 + 0.5)
    }
  }

  public playCountdownBeep(isGo: boolean): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    if (!isGo) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(440, now)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.22, now + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17)
      osc.connect(gain)
      gain.connect(this.compressor)
      osc.start(now)
      osc.stop(now + 0.19)
    } else {
      // Energetic bright major chord at GO!
      const chord = [523.25, 659.25, 783.99, 1046.5]
      for (let i = 0; i < chord.length; i++) {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(chord[i], now)
        gain.gain.setValueAtTime(0.001, now)
        gain.gain.linearRampToValueAtTime(i === 3 ? 0.15 : 0.13, now + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42)
        osc.connect(gain)
        gain.connect(this.compressor)
        osc.start(now)
        osc.stop(now + 0.44)
      }
    }
  }

  public playBoostPad(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    // Energetic ascending synth whoosh
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(240, now)
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.24)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(750, now)
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.24)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.18, now + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.3)

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const nFilter = ctx.createBiquadFilter()
      nFilter.type = 'bandpass'
      nFilter.Q.value = 1.6
      nFilter.frequency.setValueAtTime(480, now)
      nFilter.frequency.exponentialRampToValueAtTime(2400, now + 0.26)
      const nGain = ctx.createGain()
      nGain.gain.setValueAtTime(0.01, now)
      nGain.gain.linearRampToValueAtTime(0.22, now + 0.04)
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
      noise.connect(nFilter)
      nFilter.connect(nGain)
      nGain.connect(this.compressor)
      noise.start(now)
      noise.stop(now + 0.3)
    }
  }

  public playPropSmash(kind: PropKind): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    if (kind === 'ICE_CRYSTAL') {
      // Crystalline high shatter chime + crunch
      osc.type = 'sine'
      osc.frequency.setValueAtTime(1480, now)
      osc.frequency.exponentialRampToValueAtTime(2220, now + 0.14)
      gain.gain.setValueAtTime(0.18, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
    } else if (kind === 'CRATE') {
      // Crisp wooden crate crack
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(210, now)
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.11)
      gain.gain.setValueAtTime(0.32, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
    } else if (kind === 'BARREL') {
      // Punchy hollow metal drum pop
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(340, now)
      osc.frequency.exponentialRampToValueAtTime(125, now + 0.14)
      gain.gain.setValueAtTime(0.28, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
    } else {
      // Cone / barrier hollow pop
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(270, now)
      osc.frequency.exponentialRampToValueAtTime(98, now + 0.1)
      gain.gain.setValueAtTime(0.26, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
    }
    osc.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.18)

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = kind === 'ICE_CRYSTAL' ? 3200 : 1200
      filter.Q.value = 1.4
      const nGain = ctx.createGain()
      nGain.gain.setValueAtTime(0.16, now)
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
      noise.connect(filter)
      filter.connect(nGain)
      nGain.connect(this.compressor)
      noise.start(now)
      noise.stop(now + 0.11)
    }
  }

  public playComboBank(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime
    // Satisfying upward two-note sunlit gold chime (G5 -> D6)
    const notes = [783.99, 1174.66]
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.065
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(notes[i], t0)
      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.linearRampToValueAtTime(0.19, t0 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25)
      osc.connect(gain)
      gain.connect(this.compressor)
      osc.start(t0)
      osc.stop(t0 + 0.26)
    }
  }

  public playComboLost(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime
    // Dull thud sound on wall-slam combo break
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(140, now)
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.2)
    filter.type = 'lowpass'
    filter.frequency.value = 340
    gain.gain.setValueAtTime(0.32, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.24)
  }

  public playOvertakeChime(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(659.25, now)
    osc.frequency.exponentialRampToValueAtTime(987.77, now + 0.1)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.14, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19)
    osc.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.21)
  }

  public playUpgradeChime(): void {
    this.unlock()
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    // Crisp mechanical wrench click + rising 3-note sunlit power-up triad
    const clickOsc = ctx.createOscillator()
    const clickGain = ctx.createGain()
    clickOsc.type = 'triangle'
    clickOsc.frequency.setValueAtTime(240, now)
    clickOsc.frequency.exponentialRampToValueAtTime(95, now + 0.06)
    clickGain.gain.setValueAtTime(0.24, now)
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07)
    clickOsc.connect(clickGain)
    clickGain.connect(this.compressor)
    clickOsc.start(now)
    clickOsc.stop(now + 0.08)

    const notes = [523.25, 659.25, 783.99, 1046.5]
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + 0.03 + i * 0.055
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(notes[i], t0)
      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.linearRampToValueAtTime(0.16, t0 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22)
      osc.connect(gain)
      gain.connect(this.compressor)
      osc.start(t0)
      osc.stop(t0 + 0.24)
    }
  }

  public playStarStamp(): void {
    const ctx = this.getReadyContext()
    if (!ctx || !this.compressor) return
    const now = ctx.currentTime

    const notes = [783.99, 987.77, 1174.66, 1567.98]
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.06
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(notes[i], t0)
      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.linearRampToValueAtTime(0.17, t0 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34)
      osc.connect(gain)
      gain.connect(this.compressor)
      osc.start(t0)
      osc.stop(t0 + 0.36)
    }
  }

  private getReadyContext(): AudioContext | null {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      this.muted ||
      this.paused ||
      document.hidden
    ) {
      return null
    }
    return this.ctx
  }

  public dispose(): void {
    this.disposed = true
    window.removeEventListener('pointerdown', this.handleFirstGesture, true)
    window.removeEventListener('touchstart', this.handleFirstGesture, true)
    window.removeEventListener('keydown', this.handleFirstGesture, true)
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)

    try {
      this.engineOscA?.stop()
      this.engineOscB?.stop()
      this.turboOsc?.stop()
      this.driftNoiseSource?.stop()
    } catch {
      // Ignore stop errors if nodes never started
    }

    if (this.ctx) {
      this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}
