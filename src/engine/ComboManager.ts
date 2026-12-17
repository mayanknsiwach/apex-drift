import type { CarState, ComboTelemetry } from '../types/game'

const GRACE_WINDOW_SEC = 2.8

export interface ComboCallbacks {
  onMultiplierUp?: (multiplier: number) => void
  onComboBanked?: (bankedScore: number, multiplier: number) => void
  onComboLost?: () => void
}

export class ComboManager {
  private unbankedPoints = 0
  private multiplier = 1
  private maxMultiplierReached = 1
  private graceTimer = 0
  private driftChainSec = 0
  private chainEventCount = 0
  private totalBankedScore = 0
  private readonly callbacks: ComboCallbacks

  constructor(callbacks: ComboCallbacks = {}) {
    this.callbacks = callbacks
  }

  public reset(): void {
    this.unbankedPoints = 0
    this.multiplier = 1
    this.maxMultiplierReached = 1
    this.graceTimer = 0
    this.driftChainSec = 0
    this.chainEventCount = 0
    this.totalBankedScore = 0
  }

  private recomputeMultiplier(): void {
    const prev = this.multiplier
    let next = 1
    if (
      this.unbankedPoints >= 980 ||
      this.driftChainSec >= 5.2 ||
      this.chainEventCount >= 4
    ) {
      next = 5
    } else if (
      this.unbankedPoints >= 620 ||
      this.driftChainSec >= 3.8 ||
      this.chainEventCount >= 3
    ) {
      next = 4
    } else if (
      this.unbankedPoints >= 340 ||
      this.driftChainSec >= 2.4 ||
      this.chainEventCount >= 2
    ) {
      next = 3
    } else if (
      this.unbankedPoints >= 140 ||
      this.driftChainSec >= 1.2 ||
      this.chainEventCount >= 1
    ) {
      next = 2
    }

    if (next > prev) {
      this.multiplier = next
      if (next > this.maxMultiplierReached) {
        this.maxMultiplierReached = next
      }
      this.callbacks.onMultiplierUp?.(next)
    } else {
      this.multiplier = Math.max(this.multiplier, next)
    }
  }

  public update(car: CarState, dt: number, isRacing: boolean): void {
    if (!isRacing) return

    if (
      !car.finished &&
      car.isDrifting &&
      car.isGrounded &&
      car.respawnTimer <= 0 &&
      car.speed > 12
    ) {
      const rate =
        car.speed * (0.65 + Math.abs(car.visualDriftAngle) * 1.4) * 2.2
      this.unbankedPoints += rate * dt
      this.driftChainSec += dt
      this.graceTimer = GRACE_WINDOW_SEC
      this.recomputeMultiplier()
    } else if (this.unbankedPoints > 0 && !car.finished) {
      this.graceTimer = Math.max(0, this.graceTimer - dt)
      if (this.graceTimer <= 0) {
        this.bankNow()
      }
    }
  }

  public addChainEvent(points: number): void {
    if (points <= 0) return
    this.unbankedPoints += points
    this.chainEventCount += 1
    this.graceTimer = GRACE_WINDOW_SEC
    this.recomputeMultiplier()
  }

  public bankNow(): number {
    if (this.unbankedPoints < 1) {
      this.unbankedPoints = 0
      this.multiplier = 1
      this.graceTimer = 0
      this.driftChainSec = 0
      this.chainEventCount = 0
      return 0
    }
    const usedMult = this.multiplier
    const banked = Math.round(this.unbankedPoints) * usedMult
    this.totalBankedScore += banked
    this.unbankedPoints = 0
    this.multiplier = 1
    this.graceTimer = 0
    this.driftChainSec = 0
    this.chainEventCount = 0
    this.callbacks.onComboBanked?.(banked, usedMult)
    return banked
  }

  public getMaxMultiplierReached(): number {
    return this.maxMultiplierReached
  }

  public breakCombo(): boolean {
    const hadSignificantCombo = this.unbankedPoints >= 25
    this.unbankedPoints = 0
    this.multiplier = 1
    this.graceTimer = 0
    this.driftChainSec = 0
    this.chainEventCount = 0
    if (hadSignificantCombo) {
      this.callbacks.onComboLost?.()
    }
    return hadSignificantCombo
  }

  public getComboCoinsEarned(): number {
    return Math.min(45, Math.floor(this.totalBankedScore / 400) * 5)
  }

  public getTelemetry(): ComboTelemetry {
    return {
      unbankedPoints: Math.round(this.unbankedPoints),
      multiplier: this.multiplier,
      graceRatio: clamp01(this.graceTimer / GRACE_WINDOW_SEC),
      totalBankedScore: this.totalBankedScore,
      comboCoinsEarned: this.getComboCoinsEarned(),
      active: this.unbankedPoints >= 5,
    }
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}
