import * as THREE from 'three'
import type { CarId, GhostKind } from '../types/game'
import { formatRaceTime } from '../utils/format'
import { buildVehicleRig } from './CarMesh'
import type { VehicleRig } from './CarMesh'

function createNameplateTexture(
  label: string,
  accentColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.clearRect(0, 0, 512, 128)

    // Rounded pill background
    const x = 18
    const y = 24
    const w = 476
    const h = 80
    const r = 40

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

    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)'
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = accentColor
    ctx.stroke()

    ctx.fillStyle = '#F8FAFC'
    ctx.font = '900 38px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 256, 65)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Reusable Ghost / Rival Racer Mesh (Phase 4 Ghosts & Phase 5 Live Multiplayer Rivals).
 * Zero collision, translucent daylight tinting, and cached floating 3D nameplate sprite.
 */
export class RacerGhostMesh {
  public readonly root: THREE.Group
  public readonly carId: CarId
  public readonly colorHex: string
  private readonly rig: VehicleRig
  private readonly sprite: THREE.Sprite
  private readonly spriteMat: THREE.SpriteMaterial
  private readonly spriteTex: THREE.CanvasTexture

  constructor(
    carId: CarId,
    kind: GhostKind,
    racerName: string,
    totalTime: number,
    customColorHex?: string,
  ) {
    this.root = new THREE.Group()
    this.carId = carId

    const isChallenge = kind === 'CHALLENGE'
    const isRival = kind === 'RIVAL'
    const tintColor =
      isRival && customColorHex
        ? customColorHex
        : isChallenge
          ? '#F59E0B'
          : '#F8FAFC'
    this.colorHex = tintColor
    const emissiveColor = isRival
      ? tintColor
      : isChallenge
        ? '#FBBF24'
        : '#E0F2FE'
    const badgeAccent = isRival ? tintColor : isChallenge ? '#F59E0B' : '#BAE6FD'
    const opacity = isRival ? 0.72 : 0.44

    this.rig = buildVehicleRig(carId, {
      tintColor,
      emissiveColor,
      opacity,
    })
    this.root.add(this.rig.root)

    const label =
      kind === 'PB'
        ? `PB · ${formatRaceTime(totalTime)}`
        : kind === 'RIVAL'
          ? racerName
          : `${racerName} · ${formatRaceTime(totalTime)}`

    this.spriteTex = createNameplateTexture(label, badgeAccent)
    this.spriteMat = new THREE.SpriteMaterial({
      map: this.spriteTex,
      transparent: true,
      depthWrite: false,
    })
    this.sprite = new THREE.Sprite(this.spriteMat)
    this.sprite.position.set(0, 2.6, 0)
    this.sprite.scale.set(4.6, 1.15, 1)
    this.root.add(this.sprite)
  }

  public setPose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    roll: number,
  ): void {
    this.root.position.set(x, y, z)
    this.rig.root.rotation.y = yaw
    this.rig.chassisGroup.rotation.z = roll
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible
  }

  public dispose(): void {
    this.root.remove(this.rig.root, this.sprite)
    for (const d of this.rig.disposables) {
      d.dispose()
    }
    this.spriteMat.dispose()
    this.spriteTex.dispose()
  }
}
