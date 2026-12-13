import type { CarId, CarState, GhostFrame, GhostRecording } from '../types/game'
import { sanitizeRacerName } from '../utils/storage'

const SAMPLE_INTERVAL = 0.05 // 20 Hz
const MAX_FRAMES = 2400 // 2 minutes max

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * t
}

export interface GhostPose {
  x: number
  y: number
  z: number
  yaw: number
  roll: number
  finished: boolean
}

export class GhostManager {
  private trackId = ''
  private carId: CarId = 'dune-hauler'
  private racerName = 'DRIVER'
  private recordedFrames: GhostFrame[] = []
  private recordTimer = 0
  private activeGhost: GhostRecording | null = null

  public startRecording(
    trackId: string,
    carId: CarId,
    racerName: string,
    initialState: CarState,
  ): void {
    this.trackId = trackId
    this.carId = carId
    this.racerName = sanitizeRacerName(racerName)
    this.recordedFrames = [this.makeFrame(initialState)]
    this.recordTimer = 0
  }

  public recordStep(state: CarState, dt: number): void {
    if (this.recordedFrames.length >= MAX_FRAMES) return
    this.recordTimer += dt
    while (
      this.recordTimer >= SAMPLE_INTERVAL &&
      this.recordedFrames.length < MAX_FRAMES
    ) {
      this.recordTimer -= SAMPLE_INTERVAL
      this.recordedFrames.push(this.makeFrame(state))
    }
  }

  public finalizeRecording(state: CarState, totalTime: number): GhostRecording {
    const finalFrame = this.makeFrame(state)
    finalFrame[0] = round2(totalTime)
    finalFrame[6] = 1
    const last = this.recordedFrames[this.recordedFrames.length - 1]
    if (!last || finalFrame[0] > last[0]) {
      this.recordedFrames.push(finalFrame)
    }

    return {
      version: 1,
      trackId: this.trackId,
      carId: this.carId,
      racerName: this.racerName,
      totalTime: round2(totalTime),
      frames: this.recordedFrames.slice(),
    }
  }

  private makeFrame(s: CarState): GhostFrame {
    return [
      round2(s.elapsedTime),
      round2(s.x),
      round2(s.y),
      round2(s.z),
      round2(s.yaw),
      round2(s.bodyRoll),
      round3(s.progress),
    ]
  }

  public setActiveGhost(recording: GhostRecording | null): void {
    this.activeGhost = recording
  }

  public getActiveGhost(): GhostRecording | null {
    return this.activeGhost
  }

  public samplePlaybackAt(raceTime: number): GhostPose | null {
    const ghost = this.activeGhost
    if (!ghost || ghost.frames.length === 0) return null

    const frames = ghost.frames
    if (raceTime <= frames[0][0]) {
      const f = frames[0]
      return { x: f[1], y: f[2], z: f[3], yaw: f[4], roll: f[5], finished: false }
    }

    const lastIdx = frames.length - 1
    if (raceTime >= frames[lastIdx][0]) {
      const f = frames[lastIdx]
      return { x: f[1], y: f[2], z: f[3], yaw: f[4], roll: f[5], finished: true }
    }

    // Binary search for frame pair A <= raceTime <= B
    let lo = 0
    let hi = lastIdx
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (frames[mid][0] <= raceTime) {
        lo = mid
      } else {
        hi = mid
      }
    }

    const a = frames[lo]
    const b = frames[hi]
    const span = b[0] - a[0]
    const alpha = span > 1e-5 ? Math.max(0, Math.min(1, (raceTime - a[0]) / span)) : 0

    return {
      x: lerp(a[1], b[1], alpha),
      y: lerp(a[2], b[2], alpha),
      z: lerp(a[3], b[3], alpha),
      yaw: lerpAngle(a[4], b[4], alpha),
      roll: lerp(a[5], b[5], alpha),
      finished: false,
    }
  }

  public getSplitDelta(playerProgress: number, currentRaceTime: number): number | null {
    const ghost = this.activeGhost
    if (!ghost || ghost.frames.length < 2 || playerProgress <= 0.03) {
      return null
    }

    const frames = ghost.frames
    if (playerProgress <= frames[0][6]) {
      return currentRaceTime - frames[0][0]
    }
    const lastIdx = frames.length - 1
    if (playerProgress >= frames[lastIdx][6]) {
      return currentRaceTime - ghost.totalTime
    }

    // Binary search monotonically increasing progress values
    let lo = 0
    let hi = lastIdx
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (frames[mid][6] <= playerProgress) {
        lo = mid
      } else {
        hi = mid
      }
    }

    const a = frames[lo]
    const b = frames[hi]
    const progSpan = b[6] - a[6]
    const frac =
      progSpan > 1e-5 ? Math.max(0, Math.min(1, (playerProgress - a[6]) / progSpan)) : 0
    const ghostTimeAtProgress = lerp(a[0], b[0], frac)

    return currentRaceTime - ghostTimeAtProgress
  }
}
