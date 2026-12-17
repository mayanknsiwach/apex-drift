import * as THREE from 'three'
import { getSurfaceProfile } from '../config/surfaces'
import type { CarId, CarState, RaceStandingEntry } from '../types/game'
import { buildVehicleRig } from './CarMesh'
import type { VehicleRig } from './CarMesh'
import type { TrackSpline } from './TrackSpline'

export const PLAYER_SINGLEPLAYER_GRID_LAT = -3.4

interface AiPreset {
  id: string
  name: string
  carId: CarId
  colorHex: string
  startForward: number
  startLat: number
  basePaceRatio: number
  launchBurstSec: number
  launchRatio: number
  lineBias: number
  phase: number
}

const AI_PRESETS: ReadonlyArray<AiPreset> = [
  {
    id: 'ai-kai',
    name: 'KAI',
    carId: 'apex-hatch',
    colorHex: '#2563EB', // Cobalt Blue
    startForward: 9.5,
    startLat: 3.4,
    basePaceRatio: 0.96,
    launchBurstSec: 0,
    launchRatio: 0.96,
    lineBias: 0.25,
    phase: 0.4,
  },
  {
    id: 'ai-nova',
    name: 'NOVA',
    carId: 'solstice-wedge',
    colorHex: '#DC2626', // Crimson Red
    startForward: 9.5,
    startLat: -3.4,
    basePaceRatio: 0.91,
    launchBurstSec: 0,
    launchRatio: 0.91,
    lineBias: -0.25,
    phase: 2.1,
  },
  {
    id: 'ai-rex',
    name: 'REX',
    carId: 'ridge-runner',
    colorHex: '#059669', // Emerald Green
    startForward: 3.2,
    startLat: 3.4,
    basePaceRatio: 0.87,
    launchBurstSec: 2.8,
    launchRatio: 1.07,
    lineBias: 0.15,
    phase: 4.0,
  },
]

interface AiAgent {
  preset: AiPreset
  rig: VehicleRig
  sprite: THREE.Sprite
  spriteMat: THREE.SpriteMaterial
  spriteTex: THREE.CanvasTexture
  distance: number
  speed: number
  lateralOffset: number
  visualDriftAngle: number
  bodyRoll: number
  wheelSpin: number
  boostTimer: number
  smokeTimer: number
  overtakeCooldown: number
  wasAheadOfPlayer: boolean
  progress: number
  finished: boolean
  finishTime: number | null
  worldPos: THREE.Vector3
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function createSolidNameplateTexture(
  label: string,
  accentColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 112
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.clearRect(0, 0, 384, 112)
    const x = 16
    const y = 18
    const w = 352
    const h = 76
    const r = 38

    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + r)
    ctx.lineTo(x + w, y + h - r)
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    ctx.lineTo(x + r, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.closePath()

    ctx.fillStyle = '#0F172A'
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = accentColor
    ctx.stroke()

    ctx.fillStyle = '#FFFFFF'
    ctx.font = '900 38px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 192, 57)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export class AIRacerManager {
  public readonly group: THREE.Group
  private readonly agents: AiAgent[] = []
  private readonly tmpPos = new THREE.Vector3()
  private readonly tmpTan = new THREE.Vector3()
  private readonly tmpRight = new THREE.Vector3()
  private readonly aheadPos = new THREE.Vector3()
  private readonly aheadTan = new THREE.Vector3()
  private readonly aheadRight = new THREE.Vector3()
  private readonly overtakePos = new THREE.Vector3()
  private visible = false

  constructor() {
    this.group = new THREE.Group()

    for (const preset of AI_PRESETS) {
      const rig = buildVehicleRig(preset.carId, undefined, preset.colorHex)
      const spriteTex = createSolidNameplateTexture(preset.name, preset.colorHex)
      const spriteMat = new THREE.SpriteMaterial({
        map: spriteTex,
        transparent: true,
        depthWrite: false,
      })
      const sprite = new THREE.Sprite(spriteMat)
      sprite.position.set(0, 2.65, 0)
      sprite.scale.set(3.9, 1.12, 1)
      rig.root.add(sprite)
      rig.root.visible = false
      this.group.add(rig.root)

      this.agents.push({
        preset,
        rig,
        sprite,
        spriteMat,
        spriteTex,
        distance: 0,
        speed: 0,
        lateralOffset: preset.startLat,
        visualDriftAngle: 0,
        bodyRoll: 0,
        wheelSpin: 0,
        boostTimer: 0,
        smokeTimer: 0,
        overtakeCooldown: 0,
        wasAheadOfPlayer: true,
        progress: 0,
        finished: false,
        finishTime: null,
        worldPos: new THREE.Vector3(),
      })
    }
  }

  public setVisible(visible: boolean): void {
    this.visible = visible
    this.group.visible = visible
    for (const a of this.agents) {
      a.rig.root.visible = visible
    }
  }

  public resetToGrid(spline: TrackSpline): void {
    const spawnDist = spline.getSpawnSample().distance
    for (const a of this.agents) {
      a.distance = spawnDist + a.preset.startForward
      a.speed = 0
      a.lateralOffset = a.preset.startLat
      a.visualDriftAngle = 0
      a.bodyRoll = 0
      a.wheelSpin = 0
      a.boostTimer = 0
      a.smokeTimer = 0
      a.overtakeCooldown = 0
      a.wasAheadOfPlayer = true
      a.finished = false
      a.finishTime = null
      this.syncAgentVisual(spline, a, 0)
    }
  }

  private syncAgentVisual(
    spline: TrackSpline,
    a: AiAgent,
    elapsedTime: number,
  ): void {
    const info = spline.sampleAtDistance(
      a.distance,
      this.tmpPos,
      this.tmpTan,
      this.tmpRight,
    )
    a.progress = info.progress
    a.worldPos.copy(this.tmpPos).addScaledVector(this.tmpRight, a.lateralOffset)

    const roadYaw = Math.atan2(this.tmpTan.x, this.tmpTan.z)
    a.rig.root.position.copy(a.worldPos)
    a.rig.root.rotation.set(0, roadYaw + a.visualDriftAngle, 0)

    const roadPitch = -Math.asin(clamp(this.tmpTan.y, -0.5, 0.5))
    a.rig.chassisGroup.rotation.set(roadPitch, 0, a.bodyRoll)

    const frontSteer = clamp(-a.visualDriftAngle * 0.6, -0.45, 0.45)
    a.rig.frontLeftPivot.rotation.y = frontSteer
    a.rig.frontRightPivot.rotation.y = frontSteer
    for (const w of a.rig.wheelSpinMeshes) {
      w.rotation.x = a.wheelSpin
    }

    if (a.boostTimer > 0) {
      a.rig.flameGroup.visible = true
      const pulse = 0.85 + Math.sin(elapsedTime * 42 + a.preset.phase) * 0.25
      a.rig.flameGroup.scale.set(1, 1, pulse)
    } else {
      a.rig.flameGroup.visible = false
    }
  }

  public update(
    spline: TrackSpline,
    playerCar: CarState,
    raceTime: number,
    dt: number,
    isRunning: boolean,
    worldElapsed: number,
    onOvertake: (rivalName: string, pos: THREE.Vector3) => void,
    onRivalSmoke: (x: number, y: number, z: number, colorHex: string) => void,
    onPlayerNudge: (pushX: number, pushZ: number) => void,
  ): void {
    if (!this.visible) return

    const goldTime = Math.max(20, spline.definition.medalTimes.gold)
    const goldSpeed = clamp(spline.totalLength / goldTime, 26, 39)

    for (const a of this.agents) {
      if (!isRunning) {
        this.syncAgentVisual(spline, a, worldElapsed)
        continue
      }

      if (a.overtakeCooldown > 0) {
        a.overtakeCooldown = Math.max(0, a.overtakeCooldown - dt)
      }

      const info = spline.sampleAtDistance(
        a.distance,
        this.tmpPos,
        this.tmpTan,
        this.tmpRight,
      )
      const aheadInfo = spline.sampleAtDistance(
        a.distance + 22,
        this.aheadPos,
        this.aheadTan,
        this.aheadRight,
      )

      const surf = getSurfaceProfile(info.surface)
      const basePace =
        raceTime < a.preset.launchBurstSec
          ? a.preset.launchRatio
          : a.preset.basePaceRatio

      // Fair bounded elastic rubber-banding (±10% max)
      const progressDiff = playerCar.progress - a.progress
      const rubberMult = clamp(1 + progressDiff * 1.15, 0.9, 1.1)

      // Corner slowdown & Boost Pad surges
      const cornerDot = clamp(
        this.tmpTan.x * this.aheadTan.x + this.tmpTan.z * this.aheadTan.z,
        -1,
        1,
      )
      const cornerMult = 1 - clamp((1 - cornerDot) * 0.45, 0, 0.2)

      if (info.isBoostPad) {
        const padCenter = info.boostPadLateralRatio * info.width * 0.5
        if (Math.abs(a.lateralOffset - padCenter) < info.width * 0.38) {
          a.boostTimer = 1.05
        }
      }
      if (a.boostTimer > 0) {
        a.boostTimer = Math.max(0, a.boostTimer - dt)
      }
      const boostMult = a.boostTimer > 0 ? 1.24 : 1.0
      const launchRamp = a.finished ? 0.4 : clamp(raceTime / 0.95, 0.35, 1.0)

      const targetSpeed =
        goldSpeed *
        basePace *
        rubberMult *
        surf.speedMult *
        cornerMult *
        boostMult *
        launchRamp

      a.speed = lerp(a.speed, targetSpeed, Math.min(1, 3.8 * dt))
      a.distance = Math.min(spline.totalLength, a.distance + a.speed * dt)

      // Dynamic outer -> apex -> outer racing line
      const halfSafeW = Math.max(3.5, info.width * 0.5 - 2.3)
      let desiredLat = Math.sin(raceTime * 0.72 + a.preset.phase) * 2.2
      if (aheadInfo.innerCurbSide === 'left') {
        desiredLat = -(0.34 + a.preset.lineBias * 0.2) * halfSafeW
      } else if (aheadInfo.innerCurbSide === 'right') {
        desiredLat = (0.34 - a.preset.lineBias * 0.2) * halfSafeW
      } else {
        desiredLat += a.preset.lineBias * halfSafeW * 0.85
      }
      desiredLat = clamp(desiredLat, -halfSafeW, halfSafeW)
      a.lateralOffset = lerp(a.lateralOffset, desiredLat, Math.min(1, 2.4 * dt))

      // Corner drift yaw, outward body roll & tire smoke
      const turnCrossY =
        this.tmpTan.z * this.aheadTan.x - this.tmpTan.x * this.aheadTan.z
      const targetSlip = clamp(
        turnCrossY * 2.5 * surf.driftSlipMult,
        -0.52,
        0.52,
      )
      a.visualDriftAngle = lerp(a.visualDriftAngle, targetSlip, Math.min(1, 5.2 * dt))
      a.bodyRoll = lerp(
        a.bodyRoll,
        clamp(-turnCrossY * 0.4, -0.17, 0.17),
        Math.min(1, 8.0 * dt),
      )
      a.wheelSpin += (a.speed * dt) / 0.44

      this.syncAgentVisual(spline, a, worldElapsed)

      if (Math.abs(a.visualDriftAngle) > 0.16 && a.speed > 14) {
        a.smokeTimer -= dt
        if (a.smokeTimer <= 0) {
          a.smokeTimer = 0.095
          onRivalSmoke(
            a.worldPos.x,
            a.worldPos.y,
            a.worldPos.z,
            surf.puffColor,
          )
        }
      }

      // Soft non-blocking separation (zero player slowdown, zero bridge fall-off)
      if (!playerCar.finished && playerCar.respawnTimer <= 0) {
        const dx = a.worldPos.x - playerCar.x
        const dz = a.worldPos.z - playerCar.z
        const distSq = dx * dx + dz * dz
        const minSep = 2.65
        if (distSq < minSep * minSep && Math.abs(a.worldPos.y - playerCar.y) < 2.0) {
          const dist = Math.max(0.15, Math.sqrt(distSq))
          const overlap = minSep - dist
          const nx = dx / dist
          const nz = dz / dist
          const latDelta = (nx * this.tmpRight.x + nz * this.tmpRight.z) * overlap * 0.75
          a.lateralOffset = clamp(a.lateralOffset + latDelta, -halfSafeW, halfSafeW)
          // Gentle player lateral nudge kept well within safe road width
          onPlayerNudge(-nx * overlap * 0.28, -nz * overlap * 0.28)
        }

        // Clean overtake detection
        if (raceTime > 1.0 && !a.finished) {
          if (!a.wasAheadOfPlayer && a.progress > playerCar.progress + 0.008) {
            a.wasAheadOfPlayer = true
          } else if (a.wasAheadOfPlayer && playerCar.progress > a.progress + 0.006) {
            a.wasAheadOfPlayer = false
            if (a.overtakeCooldown <= 0) {
              a.overtakeCooldown = 3.0
              this.overtakePos.copy(a.worldPos)
              onOvertake(a.preset.name, this.overtakePos)
            }
          }
        }
      }

      if (!a.finished && a.progress >= 0.992) {
        a.finished = true
        a.finishTime = raceTime
        a.progress = 1
      }
    }
  }

  public getStandings(
    playerName: string,
    playerCarId: CarId,
    playerCar: CarState,
  ): RaceStandingEntry[] {
    const raw: Array<Omit<RaceStandingEntry, 'rank'>> = [
      {
        id: 'local-player',
        name: playerName,
        carId: playerCarId,
        colorHex: '#F97316',
        progress: playerCar.finished ? 1 : playerCar.progress,
        finished: playerCar.finished,
        finishTime: playerCar.finishTime,
        isPlayer: true,
      },
      ...this.agents.map((a) => ({
        id: a.preset.id,
        name: a.preset.name,
        carId: a.preset.carId,
        colorHex: a.preset.colorHex,
        progress: a.finished ? 1 : a.progress,
        finished: a.finished,
        finishTime: a.finishTime,
        isPlayer: false,
      })),
    ]

    raw.sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishTime ?? 9999) - (b.finishTime ?? 9999)
      }
      if (a.finished) return -1
      if (b.finished) return 1
      if (Math.abs(b.progress - a.progress) > 1e-4) {
        return b.progress - a.progress
      }
      return a.isPlayer ? -1 : 1
    })

    return raw.map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }))
  }

  public dispose(): void {
    for (const a of this.agents) {
      for (const d of a.rig.disposables) {
        d.dispose()
      }
      a.spriteMat.dispose()
      a.spriteTex.dispose()
    }
  }
}
