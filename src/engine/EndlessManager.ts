import * as THREE from 'three'
import type { CarState, EndlessTelemetry } from '../types/game'
import type { TrackSpline } from './TrackSpline'

const INITIAL_ENDLESS_TIMER = 25.0
const GATE_RATIOS: ReadonlyArray<number> = [0.25, 0.5, 0.75, 0.955]

interface EndlessGate {
  ratio: number
  y: number
  group: THREE.Group
  bannerMat: THREE.MeshStandardMaterial
  ringMat: THREE.MeshBasicMaterial
}

function createGateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#0EA5B7'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.fillStyle = '#F59E0B'
  ctx.fillRect(0, 0, canvas.width, 16)
  ctx.fillRect(0, canvas.height - 16, canvas.width, 16)

  ctx.fillStyle = '#FFFFFF'
  ctx.font = 'italic 900 54px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('CHECKPOINT  >>>', canvas.width * 0.5, canvas.height * 0.5 + 2)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export class EndlessManager {
  public readonly group: THREE.Group
  private gates: EndlessGate[] = []
  private disposables: Array<{ dispose: () => void }> = []

  private active = false
  private timeRemaining = INITIAL_ENDLESS_TIMER
  private totalRunTime = 0
  private checkpointsCleared = 0
  private loopNumber = 1
  private nextGateIndex = 0
  private bestScore = 0
  private bestCheckpoints = 0

  constructor() {
    this.group = new THREE.Group()
    this.group.visible = false
  }

  public buildForTrack(spline: TrackSpline): void {
    this.clearGates()

    const bannerTex = createGateTexture()
    this.disposables.push(bannerTex)

    const postMat = new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      roughness: 0.45,
      metalness: 0.1,
      flatShading: true,
    })
    this.disposables.push(postMat)

    for (let i = 0; i < GATE_RATIOS.length; i++) {
      const ratio = GATE_RATIOS[i]
      const sample = spline.getSampleByProgress(ratio)
      const yaw = Math.atan2(sample.tangent.x, sample.tangent.z)
      const span = sample.width + 1.2
      const height = 6.2

      const gateGroup = new THREE.Group()
      gateGroup.position.copy(sample.position)
      gateGroup.rotation.y = yaw

      const postGeo = new THREE.BoxGeometry(0.65, height, 0.65)
      const leftPost = new THREE.Mesh(postGeo, postMat)
      leftPost.position.set(-span * 0.5, height * 0.5 - 0.3, 0)
      const rightPost = new THREE.Mesh(postGeo, postMat)
      rightPost.position.set(span * 0.5, height * 0.5 - 0.3, 0)

      const bannerGeo = new THREE.BoxGeometry(span + 0.8, 1.55, 0.45)
      const bannerMat = new THREE.MeshStandardMaterial({
        map: bannerTex,
        emissive: new THREE.Color('#14B8C4'),
        emissiveIntensity: 0.32,
        roughness: 0.35,
      })
      const crossbar = new THREE.Mesh(bannerGeo, bannerMat)
      crossbar.position.set(0, height - 0.5, 0)

      const stripGeo = new THREE.BoxGeometry(sample.width - 1.2, 0.12, 1.4)
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#FBBF24',
        transparent: true,
        opacity: 0.52,
      })
      const floorStrip = new THREE.Mesh(stripGeo, ringMat)
      floorStrip.position.set(0, 0.08, 0)

      gateGroup.add(leftPost, rightPost, crossbar, floorStrip)
      this.group.add(gateGroup)
      this.disposables.push(postGeo, bannerGeo, bannerMat, stripGeo, ringMat)

      this.gates.push({
        ratio,
        y: sample.position.y,
        group: gateGroup,
        bannerMat,
        ringMat,
      })
    }
  }

  public start(
    spline: TrackSpline,
    bestScore: number,
    bestCheckpoints: number,
  ): void {
    if (this.gates.length === 0) {
      this.buildForTrack(spline)
    }
    this.active = true
    this.timeRemaining = INITIAL_ENDLESS_TIMER
    this.totalRunTime = 0
    this.checkpointsCleared = 0
    this.loopNumber = 1
    this.nextGateIndex = 0
    this.bestScore = bestScore
    this.bestCheckpoints = bestCheckpoints
    this.group.visible = true
    this.syncGateVisibility()
  }

  public stop(): void {
    this.active = false
    this.group.visible = false
  }

  public isActive(): boolean {
    return this.active
  }

  public getPaceMultiplier(): number {
    return 1 + Math.min(0.18, this.checkpointsCleared * 0.02)
  }

  public addDriftTimeBonus(seconds: number): void {
    if (!this.active || seconds <= 0) return
    this.timeRemaining += seconds
  }

  public onLoopWrapped(): void {
    if (!this.active) return
    this.loopNumber += 1
    this.nextGateIndex = 0
    this.syncGateVisibility()
  }

  private computeCheckpointBonus(cpNumber: number): number {
    if (cpNumber <= 6) return 11.0
    const reduced = 11.0 - (cpNumber - 6) * 0.7
    return Math.round(Math.max(7.5, reduced) * 10) / 10
  }

  private syncGateVisibility(): void {
    for (let i = 0; i < this.gates.length; i++) {
      this.gates[i].group.visible = this.active && i >= this.nextGateIndex
    }
  }

  public step(
    car: CarState,
    dt: number,
    isCountdownLocked: boolean,
    worldElapsed: number,
    callbacks: {
      onCheckpoint: (cpNumber: number, addedSeconds: number, paceMult: number) => void
      onTimeExpired: (totalElapsed: number) => void
    },
  ): void {
    if (!this.active || car.finished) return

    if (!isCountdownLocked) {
      this.totalRunTime += dt
      this.timeRemaining = Math.max(0, this.timeRemaining - dt)

      if (
        this.nextGateIndex < this.gates.length &&
        car.progress >= this.gates[this.nextGateIndex].ratio
      ) {
        this.checkpointsCleared += 1
        const bonus = this.computeCheckpointBonus(this.checkpointsCleared)
        this.timeRemaining += bonus
        this.nextGateIndex += 1
        this.syncGateVisibility()
        callbacks.onCheckpoint(
          this.checkpointsCleared,
          bonus,
          this.getPaceMultiplier(),
        )
      }

      if (this.timeRemaining <= 0) {
        this.timeRemaining = 0
        callbacks.onTimeExpired(this.totalRunTime)
      }
    }

    const pulse = 0.4 + 0.35 * Math.sin(worldElapsed * 5.2)
    for (let i = 0; i < this.gates.length; i++) {
      const gate = this.gates[i]
      if (!gate.group.visible) continue
      const isNext = i === this.nextGateIndex
      gate.bannerMat.emissive.set(isNext ? '#F59E0B' : '#14B8C4')
      gate.bannerMat.emissiveIntensity = isNext ? pulse + 0.25 : 0.25
      gate.ringMat.opacity = isNext ? 0.5 + 0.28 * Math.sin(worldElapsed * 6) : 0.35
    }
  }

  public getCheckpointsCleared(): number {
    return this.checkpointsCleared
  }

  public getTotalRunTime(): number {
    return this.totalRunTime
  }

  public getTelemetry(): EndlessTelemetry | null {
    if (!this.active) return null
    return {
      active: true,
      timeRemaining: Math.max(0, this.timeRemaining),
      checkpointsCleared: this.checkpointsCleared,
      bestScore: this.bestScore,
      bestCheckpoints: this.bestCheckpoints,
      loopNumber: this.loopNumber,
    }
  }

  private clearGates(): void {
    for (const g of this.gates) {
      this.group.remove(g.group)
    }
    this.gates = []
    for (const d of this.disposables) {
      d.dispose()
    }
    this.disposables = []
  }

  public dispose(): void {
    this.clearGates()
  }
}
