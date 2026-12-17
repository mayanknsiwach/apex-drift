import * as THREE from 'three'
import { getCarDefinition, getEffectiveCarModifiers } from '../config/cars'
import { getSurfaceProfile } from '../config/surfaces'
import type {
  CarDefinition,
  CarModifiers,
  CarState,
  CarUpgradeLevels,
  EngineEventCallbacks,
  HandlingMode,
  InputState,
  SurfaceType,
} from '../types/game'
import { computeMedalTier } from '../utils/storage'
import type { TrackSpline } from './TrackSpline'
import { TrackSpline as TrackSplineClass } from './TrackSpline'

export const FIXED_DT = 1 / 60

const BASE_TOP_SPEED = 34
const BOOST_TOP_SPEED = 46
const BASE_ACCEL = 44
const BOOST_ACCEL = 68
const BRAKE_DECEL = 48
const REVERSE_MAX_SPEED = -12
const MAX_TURN_RATE = 3.55
const JUMP_LAUNCH_VY = 13.5
const GRAVITY = 30
const RESPAWN_DURATION = 0.35
const BASE_DRAG = 1.15

const GRIP_STRAIGHT = 3.6
const GRIP_TURNING = 1.6
const GRIP_SPACE_DRIFT = 1.25

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

interface ResolvedIcePatch {
  x: number
  y: number
  z: number
  tx: number
  tz: number
  rx: number
  rz: number
  radiusLength: number
  radiusWidth: number
}

export class DriftPhysics {
  public readonly state: CarState
  private spline: TrackSpline
  private carDef: CarDefinition
  private carUpgrades: CarUpgradeLevels | undefined
  private isMultiplayer = false
  private useProSpec = false
  private endlessMode = false
  private endlessPaceMult = 1.0
  private keySteerSmoothed = 0
  private carMods: CarModifiers
  private handlingMode: HandlingMode = 'ARCADE'
  private isManualBoostActive = false
  private wallBrushCooldown = 0
  private padHitCooldown = 0
  private driftGraceTimer = 0
  private landingBounceVel = 0
  private resolvedIcePatches: ResolvedIcePatch[] = []
  private callbacks: EngineEventCallbacks
  private readonly eventPos = new THREE.Vector3()

  constructor(
    spline: TrackSpline,
    carDef: CarDefinition = getCarDefinition('dune-hauler'),
    callbacks: EngineEventCallbacks = {},
  ) {
    this.spline = spline
    this.carDef = carDef
    this.carMods = getEffectiveCarModifiers(carDef.id, undefined, false)
    this.callbacks = callbacks
    this.state = this.createInitialState()
    this.rebuildIcePatches()
    this.reset()
  }

  private createInitialState(): CarState {
    return {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      moveYaw: Math.PI,
      travelAngle: Math.PI,
      visualDriftAngle: 0,
      yaw: Math.PI,
      angularVel: 0,
      landingBounceOffset: 0,
      landingBouncePitch: 0,
      roadPitch: 0,
      tumblePitch: 0,
      tumbleRoll: 0,
      speed: 0,
      forwardSpeed: 0,
      lateralSpeed: 0,
      slipAngleRad: 0,
      frontWheelSteer: 0,
      wheelSpin: 0,
      bodyRoll: 0,
      bodyPitch: 0,
      isGrounded: true,
      isDrifting: false,
      isBoosting: false,
      isBraking: false,
      wasOnJumpRamp: false,
      isOnIcePatch: false,
      activeSurface: this.spline.definition.primarySurface,
      boostCharge: 0,
      driftCombo: 0,
      driftHoldTime: 0,
      boostPadTimer: 0,
      respawnTimer: 0,
      lastCheckpointIndex: 0,
      currentSampleIndex: 0,
      currentTangentX: 0,
      currentTangentZ: -1,
      progress: 0,
      elapsedTime: 0,
      finished: false,
      finishTime: null,
      conesHit: 0,
      totalCones: this.spline.definition.cones.length,
      coinsCollected: 0,
      totalCoinsInTrack: this.spline.definition.coins.length,
    }
  }

  public setTrackSpline(spline: TrackSpline): void {
    this.spline = spline
    this.rebuildIcePatches()
    this.reset()
  }

  private rebuildIcePatches(): void {
    const patches = this.spline.definition.icePatches ?? []
    this.resolvedIcePatches = patches.map((patch) => {
      const sample = this.spline.getSampleByProgress(patch.ratio)
      const latOffset = patch.lateralRatio * (sample.width * 0.5 - 2.0)
      const pos = sample.position.clone().addScaledVector(sample.right, latOffset)
      return {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        tx: sample.tangent.x,
        tz: sample.tangent.z,
        rx: sample.right.x,
        rz: sample.right.z,
        radiusLength: patch.radiusLength ?? 9.5,
        radiusWidth: patch.radiusWidth ?? 4.8,
      }
    })
  }

  public setTotalProps(count: number): void {
    this.state.totalCones = count
  }

  public applySoftSeparation(pushX: number, pushZ: number): void {
    this.state.x += pushX
    this.state.z += pushZ
  }

  public setCarDefinition(carDef: CarDefinition): void {
    this.carDef = carDef
    this.carMods = getEffectiveCarModifiers(
      this.carDef.id,
      this.carUpgrades,
      this.isMultiplayer,
      this.useProSpec,
    )
  }

  public setCarSpecs(
    upgrades: CarUpgradeLevels | undefined,
    isMultiplayer: boolean,
    useProSpec = false,
  ): void {
    this.carUpgrades = upgrades
    this.isMultiplayer = isMultiplayer
    this.useProSpec = useProSpec
    this.carMods = getEffectiveCarModifiers(
      this.carDef.id,
      this.carUpgrades,
      this.isMultiplayer,
      this.useProSpec,
    )
  }

  public setEndlessMode(enabled: boolean): void {
    this.endlessMode = enabled
    this.endlessPaceMult = 1.0
  }

  public setEndlessPaceMult(mult: number): void {
    this.endlessPaceMult = Math.max(1.0, Math.min(1.25, mult))
  }

  public forceFinishEndless(totalTime: number): void {
    const s = this.state
    if (s.finished) return
    s.finished = true
    s.finishTime = totalTime
    s.isDrifting = false
    s.isBoosting = false
    this.isManualBoostActive = false
    this.callbacks.onFinish?.('NONE', totalTime, this.spline.definition.id)
  }

  public setHandlingMode(mode: HandlingMode): void {
    this.handlingMode = mode
  }

  public getHandlingMode(): HandlingMode {
    return this.handlingMode
  }

  public awardConeHit(): void {
    this.state.conesHit += 1
    this.state.boostCharge = Math.min(100, this.state.boostCharge + 15)
  }

  public awardCoinCollect(): void {
    this.state.coinsCollected += 1
  }

  public reset(): void {
    const spawn = this.spline.getSpawnSample()
    const s = this.state
    const spawnYaw = Math.atan2(spawn.tangent.x, spawn.tangent.z)
    s.x = spawn.position.x
    s.y = spawn.position.y
    s.z = spawn.position.z
    s.vx = 0
    s.vy = 0
    s.vz = 0
    s.moveYaw = spawnYaw
    s.travelAngle = spawnYaw
    s.visualDriftAngle = 0
    s.yaw = spawnYaw
    s.angularVel = 0
    s.landingBounceOffset = 0
    s.landingBouncePitch = 0
    s.roadPitch = -Math.asin(clamp(spawn.tangent.y, -0.5, 0.5))
    s.tumblePitch = 0
    s.tumbleRoll = 0
    s.speed = 0
    s.forwardSpeed = 0
    s.lateralSpeed = 0
    s.slipAngleRad = 0
    s.frontWheelSteer = 0
    s.wheelSpin = 0
    s.bodyRoll = 0
    s.bodyPitch = 0
    s.isGrounded = true
    s.isDrifting = false
    s.isBoosting = false
    s.isBraking = false
    s.wasOnJumpRamp = false
    s.isOnIcePatch = false
    s.activeSurface = spawn.surface
    s.boostCharge = 0
    s.driftCombo = 0
    s.driftHoldTime = 0
    s.boostPadTimer = 0
    s.respawnTimer = 0
    s.lastCheckpointIndex = 0
    s.currentSampleIndex = spawn.index
    s.currentTangentX = spawn.tangent.x
    s.currentTangentZ = spawn.tangent.z
    s.progress = spawn.progress
    s.elapsedTime = 0
    s.finished = false
    s.finishTime = null
    s.conesHit = 0
    s.totalCones = this.spline.definition.cones.length
    s.coinsCollected = 0
    s.totalCoinsInTrack = this.spline.definition.coins.length
    this.isManualBoostActive = false
    this.wallBrushCooldown = 0
    this.padHitCooldown = 0
    this.driftGraceTimer = 0
    this.landingBounceVel = 0
    this.keySteerSmoothed = 0
  }

  public resetToGridSlot(slot: number, lateralOffsets: readonly number[]): void {
    this.reset()
    const spawn = this.spline.getSpawnSample()
    const lat = lateralOffsets[Math.max(0, Math.min(lateralOffsets.length - 1, slot))] ?? 0
    this.state.x = spawn.position.x + spawn.right.x * lat
    this.state.z = spawn.position.z + spawn.right.z * lat
  }

  public resetToSinglePlayerGrid(lateralOffset: number, forwardOffset = 0): void {
    this.reset()
    const spawn = this.spline.getSpawnSample()
    this.state.x = spawn.position.x + spawn.right.x * lateralOffset + spawn.tangent.x * forwardOffset
    this.state.z = spawn.position.z + spawn.right.z * lateralOffset + spawn.tangent.z * forwardOffset
  }

  public respawnKeepRaceClock(): void {
    this.respawnAtLastCheckpoint()
  }

  private respawnAtLastCheckpoint(): void {
    const cp = this.spline.getCheckpointSample(this.state.lastCheckpointIndex)
    const s = this.state
    const cpYaw = Math.atan2(cp.tangent.x, cp.tangent.z)
    s.x = cp.position.x
    s.y = cp.position.y
    s.z = cp.position.z
    s.vx = 0
    s.vy = 0
    s.vz = 0
    s.moveYaw = cpYaw
    s.travelAngle = cpYaw
    s.visualDriftAngle = 0
    s.yaw = cpYaw
    s.angularVel = 0
    s.landingBounceOffset = 0
    s.landingBouncePitch = 0
    s.roadPitch = -Math.asin(clamp(cp.tangent.y, -0.5, 0.5))
    s.tumblePitch = 0
    s.tumbleRoll = 0
    s.speed = 0
    s.forwardSpeed = 0
    s.lateralSpeed = 0
    s.slipAngleRad = 0
    s.bodyRoll = 0
    s.bodyPitch = 0
    s.isGrounded = true
    s.isDrifting = false
    s.isBoosting = false
    s.isBraking = false
    s.wasOnJumpRamp = false
    s.isOnIcePatch = false
    s.activeSurface = cp.surface
    s.driftCombo = 0
    s.driftHoldTime = 0
    s.boostPadTimer = 0
    s.respawnTimer = 0
    s.currentSampleIndex = cp.index
    s.currentTangentX = cp.tangent.x
    s.currentTangentZ = cp.tangent.z
    s.progress = cp.progress
    this.isManualBoostActive = false
    this.wallBrushCooldown = 0
    this.padHitCooldown = 0
    this.driftGraceTimer = 0
    this.landingBounceVel = 0
    this.keySteerSmoothed = 0
  }

  private getEffectiveGripMult(surface: SurfaceType): number {
    const baseGrip = getSurfaceProfile(surface).gripMult
    if (baseGrip < 1.0 && this.carDef.modifiers.lowGripMitigation > 0) {
      return baseGrip + (1.0 - baseGrip) * this.carDef.modifiers.lowGripMitigation
    }
    return baseGrip
  }

  public step(input: InputState, isRacing: boolean, lockControls = false): void {
    const s = this.state
    const dt = FIXED_DT

    if (!isRacing || lockControls) {
      return
    }

    if (!s.finished) {
      s.elapsedTime += dt
    }

    if (s.respawnTimer > 0) {
      s.respawnTimer -= dt
      if (s.respawnTimer <= 0) {
        this.respawnAtLastCheckpoint()
      }
      return
    }

    if (this.wallBrushCooldown > 0) {
      this.wallBrushCooldown = Math.max(0, this.wallBrushCooldown - dt)
    }
    if (this.padHitCooldown > 0) {
      this.padHitCooldown = Math.max(0, this.padHitCooldown - dt)
    }

    const activeSurface = getSurfaceProfile(s.activeSurface)
    const carMods = this.carMods

    const effectiveBrake = clamp(input.brake, 0, 1)
    const effectiveThrottle = s.finished
      ? 0
      : this.handlingMode === 'ARCADE'
        ? effectiveBrake > 0.1
          ? 0
          : 1.0
        : clamp(input.throttle, 0, 1)

    let steerInput = 0
    if (!s.finished) {
      if (Math.abs(input.steer) > 0.01) {
        this.keySteerSmoothed = lerp(
          this.keySteerSmoothed,
          clamp(input.steer, -1, 1),
          Math.min(1, 9.0 * dt),
        )
        steerInput = this.keySteerSmoothed
      } else if (input.aimTarget !== null) {
        this.keySteerSmoothed = 0
        const desiredYaw = Math.atan2(
          input.aimTarget.x - s.x,
          input.aimTarget.z - s.z,
        )
        const angleDiff = normalizeAngle(desiredYaw - s.moveYaw)
        steerInput = clamp(angleDiff * 2.4, -1, 1)
      } else {
        // Subtle automatic counter-steer stabilization on key release
        const autoCounter =
          s.isGrounded && Math.abs(s.visualDriftAngle) > 0.08
            ? clamp(-s.visualDriftAngle * 0.55, -0.32, 0.32)
            : 0
        this.keySteerSmoothed = lerp(
          this.keySteerSmoothed,
          autoCounter,
          Math.min(1, 10.5 * dt),
        )
        steerInput = this.keySteerSmoothed
      }
    }

    if (s.boostPadTimer > 0) {
      s.boostPadTimer = Math.max(0, s.boostPadTimer - dt)
    }

    const boostRequested = input.boost || input.drift

    if (!s.finished && boostRequested && s.isGrounded) {
      if (!this.isManualBoostActive && s.boostCharge >= 20) {
        this.isManualBoostActive = true
      }
    } else if (!boostRequested) {
      this.isManualBoostActive = false
    }

    if (this.isManualBoostActive) {
      const drainRate = 26 / carMods.boostDurationMult
      s.boostCharge = Math.max(0, s.boostCharge - drainRate * dt)
      if (s.boostCharge <= 0.1) {
        s.boostCharge = 0
        this.isManualBoostActive = false
      }
    }

    const wasBoosting = s.isBoosting
    s.isBoosting = !s.finished && (this.isManualBoostActive || s.boostPadTimer > 0)
    if (!wasBoosting && s.isBoosting) {
      this.callbacks.onBoostStart?.()
    }

    const sinM = Math.sin(s.moveYaw)
    const cosM = Math.cos(s.moveYaw)
    const fwdX = sinM
    const fwdZ = cosM
    const rightX = -cosM
    const rightZ = sinM

    let forwardSpeed = s.vx * fwdX + s.vz * fwdZ
    let lateralSpeed = s.vx * rightX + s.vz * rightZ

    s.isBraking = effectiveBrake > 0.1 && forwardSpeed > 1.5

    if (s.isGrounded) {
      const speedSteerScale = clamp(Math.hypot(s.vx, s.vz) / 8, 0.25, 1.0)
      const reverseDir = forwardSpeed < -0.5 ? -1 : 1
      const targetAngVel =
        steerInput * MAX_TURN_RATE * carMods.turnMult * speedSteerScale * reverseDir
      s.angularVel = lerp(s.angularVel, targetAngVel, Math.min(1, 15 * dt))
      s.moveYaw = normalizeAngle(s.moveYaw + s.angularVel * dt)

      const nSin = Math.sin(s.moveYaw)
      const nCos = Math.cos(s.moveYaw)
      const nFwdX = nSin
      const nFwdZ = nCos
      const nRightX = -nCos
      const nRightZ = nSin

      const paceMult = this.endlessMode ? this.endlessPaceMult : 1.0
      const maxTopSpeed = s.isBoosting
        ? BOOST_TOP_SPEED *
          activeSurface.speedMult *
          carMods.speedMult *
          carMods.boostSpeedMult *
          paceMult
        : BASE_TOP_SPEED * activeSurface.speedMult * carMods.speedMult * paceMult
      const accelRate =
        (s.isBoosting ? BOOST_ACCEL : BASE_ACCEL) * carMods.accelMult * paceMult

      if (effectiveThrottle > 0) {
        forwardSpeed += effectiveThrottle * accelRate * dt
      } else if (s.isBoosting) {
        forwardSpeed += BOOST_ACCEL * carMods.accelMult * dt
      }

      if (effectiveBrake > 0) {
        if (this.handlingMode === 'ARCADE') {
          // Drift-tightening brake in Arcade: carves tighter corners without dead-stopping
          if (forwardSpeed > 13.5) {
            forwardSpeed = Math.max(
              13.5,
              forwardSpeed - BRAKE_DECEL * 0.72 * effectiveBrake * dt,
            )
          }
        } else if (forwardSpeed > 0.5) {
          forwardSpeed = Math.max(0, forwardSpeed - BRAKE_DECEL * effectiveBrake * dt)
        } else {
          forwardSpeed = Math.max(
            REVERSE_MAX_SPEED,
            forwardSpeed - 20 * effectiveBrake * dt,
          )
        }
      }

      forwardSpeed *= Math.exp(-BASE_DRAG * dt)
      if (effectiveThrottle === 0 && !s.isBoosting && effectiveBrake === 0) {
        forwardSpeed *= Math.exp(-1.5 * dt)
      }
      if (forwardSpeed > maxTopSpeed) {
        forwardSpeed = lerp(forwardSpeed, maxTopSpeed, Math.min(1, 6.5 * dt))
      }

      // Dynamic Corner Oversteer scaled cleanly by terrain gripMult & lateralDamping (1.0 on Limestone)
      const gripMult = this.getEffectiveGripMult(s.activeSurface)
      const icePatchMult = s.isOnIcePatch ? 0.85 : 1.0
      const steerMag = Math.abs(steerInput)
      const baseCornerGrip = lerp(GRIP_STRAIGHT, GRIP_TURNING, steerMag)
      const brakeDriftLoose =
        this.handlingMode === 'ARCADE' &&
        effectiveBrake > 0.1 &&
        Math.abs(steerInput) > 0.1
          ? 0.78
          : 1.0
      const lateralGrip =
        (input.drift ? Math.min(baseCornerGrip, GRIP_SPACE_DRIFT) : baseCornerGrip) *
        gripMult *
        activeSurface.lateralDampingMult *
        icePatchMult *
        carMods.tireGripMult *
        brakeDriftLoose

      lateralSpeed *= Math.exp(-lateralGrip * dt)

      s.vx = nFwdX * forwardSpeed + nRightX * lateralSpeed
      s.vz = nFwdZ * forwardSpeed + nRightZ * lateralSpeed
    } else {
      s.vy -= GRAVITY * dt
      s.angularVel = lerp(s.angularVel, steerInput * 1.1, Math.min(1, 4 * dt))
      s.moveYaw = normalizeAngle(s.moveYaw + s.angularVel * dt)
      s.tumblePitch = clamp(-s.vy * 0.028, -0.35, 0.35)
      s.tumbleRoll = lerp(s.tumbleRoll, 0, Math.min(1, 5 * dt))
    }

    s.forwardSpeed = forwardSpeed
    s.lateralSpeed = lateralSpeed
    s.speed = Math.hypot(s.vx, s.vz)
    s.slipAngleRad = Math.atan2(lateralSpeed, Math.max(4, Math.abs(forwardSpeed)))

    if (s.speed > 1.2 && forwardSpeed >= -0.5) {
      s.travelAngle = Math.atan2(s.vx, s.vz)
    } else {
      s.travelAngle = s.moveYaw
    }

    if (s.isGrounded && s.speed > 10) {
      const slipLimit = Math.min(0.76, 0.56 * activeSurface.driftSlipMult)
      const rawTargetDrift =
        (steerInput * 0.44 + clamp(lateralSpeed / 20, -0.35, 0.35)) *
        activeSurface.driftSlipMult
      const targetDriftAngle = clamp(rawTargetDrift, -slipLimit, slipLimit)
      const entering = Math.abs(targetDriftAngle) > Math.abs(s.visualDriftAngle)
      const driftLerp = entering ? 5.2 : 3.8
      s.visualDriftAngle = lerp(
        s.visualDriftAngle,
        targetDriftAngle,
        Math.min(1, driftLerp * dt),
      )
    } else {
      s.visualDriftAngle = lerp(s.visualDriftAngle, 0, Math.min(1, 4.2 * dt))
    }

    s.yaw = normalizeAngle(s.travelAngle + s.visualDriftAngle)

    const prevCombo = s.driftCombo
    const driftActive =
      !s.finished &&
      s.isGrounded &&
      s.speed > 12 &&
      (Math.abs(s.visualDriftAngle) > 0.14 || Math.abs(lateralSpeed) > 2.2)

    if (driftActive) {
      s.isDrifting = true
      this.driftGraceTimer = 0.24
      const chargeRate =
        28 * activeSurface.boostChargeMult * carMods.boostChargeMult
      s.boostCharge = Math.min(100, s.boostCharge + chargeRate * dt)
      s.driftHoldTime += dt
      s.driftCombo =
        s.driftHoldTime > 2.8
          ? 4
          : s.driftHoldTime > 1.8
            ? 3
            : s.driftHoldTime > 0.9
              ? 2
              : 1
      if (s.driftCombo > prevCombo) {
        this.callbacks.onDriftComboUp?.(s.driftCombo)
      }
    } else {
      s.isDrifting = false
      if (this.driftGraceTimer > 0) {
        this.driftGraceTimer -= dt
      } else {
        s.driftHoldTime = 0
        s.driftCombo = 0
      }
    }

    s.x += s.vx * dt
    s.y += s.vy * dt
    s.z += s.vz * dt

    const query = this.spline.queryTrack(s.x, s.z, s.currentSampleIndex)
    s.currentSampleIndex = query.sampleIndex
    s.currentTangentX = query.tangent.x
    s.currentTangentZ = query.tangent.z
    if (!query.isOverWaterGap) {
      s.activeSurface = query.surface
      s.progress = this.endlessMode
        ? query.progress
        : Math.max(s.progress, query.progress)
    }

    const railLimit = query.width * 0.5 - 1.2
    if (!query.isOverWaterGap && s.y <= query.roadY + 1.2) {
      if (query.signedLateralOffset < -railLimit && query.hasLeftRail) {
        const push = -railLimit - query.signedLateralOffset
        s.x += query.right.x * push
        s.z += query.right.z * push
        this.cushionWallSlide(query.right.x, query.right.z, query.tangent.x, query.tangent.z, 1)
      } else if (query.signedLateralOffset > railLimit && query.hasRightRail) {
        const push = railLimit - query.signedLateralOffset
        s.x += query.right.x * push
        s.z += query.right.z * push
        this.cushionWallSlide(query.right.x, query.right.z, query.tangent.x, query.tangent.z, -1)
      }
    }

    const withinDeck =
      !query.isOverWaterGap &&
      !query.isBeyondTrackEnds &&
      TrackSplineClass.isWithinOverhang(query.signedLateralOffset, query.width)

    const wasGrounded = s.isGrounded
    const prevVy = s.vy

    const wasOnIcePatch = s.isOnIcePatch
    let onIcePatch = false
    if (withinDeck && this.resolvedIcePatches.length > 0 && s.y <= query.roadY + 0.55) {
      for (let i = 0; i < this.resolvedIcePatches.length; i++) {
        const p = this.resolvedIcePatches[i]
        const dx = s.x - p.x
        const dz = s.z - p.z
        const along = dx * p.tx + dz * p.tz
        const across = dx * p.rx + dz * p.rz
        const nx = along / p.radiusLength
        const nz = across / p.radiusWidth
        if (nx * nx + nz * nz <= 1.0 && Math.abs(s.y - p.y) < 1.8) {
          onIcePatch = true
          break
        }
      }
    }
    s.isOnIcePatch = onIcePatch
    if (!wasOnIcePatch && onIcePatch) {
      this.eventPos.set(s.x, s.y, s.z)
      this.callbacks.onIcePatchEnter?.(this.eventPos)
    }

    if (withinDeck && s.y <= query.roadY + 0.55 && s.vy <= 2.2) {
      if (!wasGrounded && prevVy < -3.0) {
        this.landingBounceVel = clamp(prevVy * 0.14, -2.4, -0.5)
        s.landingBouncePitch = 0.08
        this.eventPos.set(s.x, query.roadY, s.z)
        this.callbacks.onLanding?.(this.eventPos, Math.abs(prevVy))
      }

      s.y = query.roadY
      s.vy = 0
      s.isGrounded = true
      s.tumblePitch = 0
      s.tumbleRoll = 0
      s.wasOnJumpRamp = query.isOnJumpRamp

      const targetRoadPitch = -Math.asin(clamp(query.tangent.y, -0.5, 0.5))
      s.roadPitch = lerp(s.roadPitch, targetRoadPitch, Math.min(1, 12 * dt))

      if (query.isOnBoostPad) {
        if (this.padHitCooldown <= 0) {
          this.padHitCooldown = 0.65
          s.boostPadTimer = 1.1 * carMods.boostDurationMult
          s.boostCharge = Math.min(100, s.boostCharge + 18)

          const pSin = Math.sin(s.moveYaw)
          const pCos = Math.cos(s.moveYaw)
          const curFwd = s.vx * pSin + s.vz * pCos
          const targetPadSpeed = Math.min(
            BOOST_TOP_SPEED *
              activeSurface.speedMult *
              carMods.speedMult *
              carMods.boostSpeedMult,
            Math.max(
              curFwd * 1.26,
              BASE_TOP_SPEED * 1.22 * activeSurface.speedMult * carMods.speedMult,
            ),
          )
          if (targetPadSpeed > curFwd) {
            const delta = targetPadSpeed - curFwd
            s.vx += pSin * delta
            s.vz += pCos * delta
            s.forwardSpeed = targetPadSpeed
            s.speed = Math.hypot(s.vx, s.vz)
          }

          s.isBoosting = true
          this.eventPos.set(s.x, s.y, s.z)
          this.callbacks.onBoostPadHit?.(this.eventPos)
        } else {
          s.boostPadTimer = Math.max(s.boostPadTimer, 0.5)
        }
      }

      const cpRatios = this.spline.definition.checkpointRatios
      while (
        s.lastCheckpointIndex + 1 < cpRatios.length &&
        query.progress >= cpRatios[s.lastCheckpointIndex + 1]
      ) {
        s.lastCheckpointIndex++
      }

      if (this.endlessMode && !s.finished && query.progress >= 0.975) {
        this.wrapEndlessLoop(query.signedLateralOffset)
        return
      }

      if (
        !this.endlessMode &&
        !s.finished &&
        query.progress >= 0.97 &&
        s.lastCheckpointIndex >= cpRatios.length - 1
      ) {
        s.finished = true
        s.finishTime = s.elapsedTime
        s.isDrifting = false
        s.isBoosting = false
        this.isManualBoostActive = false
        const medal = computeMedalTier(
          s.finishTime,
          this.spline.definition.medalTimes,
        )
        this.callbacks.onFinish?.(medal, s.finishTime, this.spline.definition.id)
      }
    } else {
      if (s.wasOnJumpRamp && query.isOverWaterGap) {
        s.wasOnJumpRamp = false
        s.isGrounded = false
        s.vy = clamp(s.speed / 16, 0.35, 1.0) * JUMP_LAUNCH_VY
        s.roadPitch = -0.22
        this.eventPos.set(s.x, s.y, s.z)
        this.callbacks.onJumpLaunch?.(this.eventPos)
      } else if (s.isGrounded) {
        s.wasOnJumpRamp = false
        s.isGrounded = false
      }
    }

    this.landingBounceVel += (-s.landingBounceOffset * 130 - this.landingBounceVel * 14) * dt
    s.landingBounceOffset = clamp(s.landingBounceOffset + this.landingBounceVel * dt, -0.26, 0.12)
    s.landingBouncePitch = lerp(s.landingBouncePitch, 0, Math.min(1, 9 * dt))

    if (s.y < -1.5 && s.respawnTimer <= 0) {
      s.respawnTimer = RESPAWN_DURATION
      this.eventPos.set(s.x, 0.08, s.z)
      this.callbacks.onWaterSplash?.(this.eventPos)
    }

    const maxRollRad = (10 * Math.PI) / 180
    const targetBodyRoll = clamp(
      (steerInput * 0.45 + s.visualDriftAngle) * 0.28,
      -maxRollRad,
      maxRollRad,
    )
    const boostSquatRad = (-3.5 * Math.PI) / 180
    const targetBodyPitch = !s.isGrounded
      ? 0
      : s.isBoosting
        ? boostSquatRad
        : s.isBraking
          ? 0.06
          : s.landingBouncePitch

    s.bodyRoll = lerp(s.bodyRoll, targetBodyRoll, Math.min(1, 10 * dt))
    s.bodyPitch = lerp(s.bodyPitch, targetBodyPitch, Math.min(1, 11 * dt))

    const maxFrontSteer = (28 * Math.PI) / 180
    const targetFrontSteer =
      Math.abs(s.visualDriftAngle) > 0.1
        ? clamp(-s.visualDriftAngle * 0.65, -maxFrontSteer, maxFrontSteer)
        : clamp(steerInput * 0.42, -maxFrontSteer, maxFrontSteer)
    s.frontWheelSteer = lerp(s.frontWheelSteer, targetFrontSteer, Math.min(1, 14 * dt))

    s.wheelSpin += (s.forwardSpeed * dt) / 0.44
  }

  private wrapEndlessLoop(lateralOffset: number): void {
    const spawn = this.spline.getSpawnSample()
    const s = this.state
    const maxLat = spawn.width * 0.5 - 2.0
    const clampedLat = clamp(lateralOffset, -maxLat, maxLat)
    const spawnYaw = Math.atan2(spawn.tangent.x, spawn.tangent.z)
    const preservedSpeed = Math.max(16, s.speed)

    s.x = spawn.position.x + spawn.right.x * clampedLat
    s.y = spawn.position.y
    s.z = spawn.position.z + spawn.right.z * clampedLat
    s.vx = Math.sin(spawnYaw) * preservedSpeed
    s.vz = Math.cos(spawnYaw) * preservedSpeed
    s.vy = 0
    s.moveYaw = spawnYaw
    s.travelAngle = spawnYaw
    s.yaw = normalizeAngle(spawnYaw + s.visualDriftAngle)
    s.forwardSpeed = preservedSpeed
    s.lateralSpeed = 0
    s.speed = preservedSpeed
    s.roadPitch = -Math.asin(clamp(spawn.tangent.y, -0.5, 0.5))
    s.isGrounded = true
    s.lastCheckpointIndex = 0
    s.currentSampleIndex = spawn.index
    s.currentTangentX = spawn.tangent.x
    s.currentTangentZ = spawn.tangent.z
    s.progress = spawn.progress
    s.activeSurface = spawn.surface

    this.callbacks.onEndlessLoopWrap?.()
  }

  private cushionWallSlide(
    rightX: number,
    rightZ: number,
    tangX: number,
    tangZ: number,
    inwardSign: number,
  ): void {
    const s = this.state
    const outwardDot = s.vx * rightX + s.vz * rightZ

    if (outwardDot * inwardSign < 0) {
      const intensity = clamp(Math.abs(outwardDot) / 10, 0.25, 1.0)
      this.eventPos.set(
        s.x - inwardSign * rightX * 1.02,
        s.y + 0.5,
        s.z - inwardSign * rightZ * 1.02,
      )
      this.callbacks.onWallScrape?.(this.eventPos, intensity)

      s.vx -= outwardDot * rightX
      s.vz -= outwardDot * rightZ

      if (this.wallBrushCooldown <= 0) {
        const isHardSlam = Math.abs(outwardDot) > 4.2
        this.wallBrushCooldown = 0.25
        s.vx *= 0.88
        s.vz *= 0.88
        if (isHardSlam) {
          this.callbacks.onWallSlam?.(this.eventPos)
        }
      }

      const roadAngle = Math.atan2(tangX, tangZ)
      const angleDiff = normalizeAngle(roadAngle - s.moveYaw)
      s.moveYaw = normalizeAngle(s.moveYaw + angleDiff * 0.3)
      s.speed = Math.hypot(s.vx, s.vz)
      if (s.speed > 1.2) {
        s.travelAngle = Math.atan2(s.vx, s.vz)
      }
      s.yaw = normalizeAngle(s.travelAngle + s.visualDriftAngle)
    }
  }
}
