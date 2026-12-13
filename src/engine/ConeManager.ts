import * as THREE from 'three'
import type { CarState } from '../types/game'
import type { TrackSpline } from './TrackSpline'

interface ConeInstance {
  mesh: THREE.Group
  basePos: THREE.Vector3
  pos: THREE.Vector3
  vel: THREE.Vector3
  angVel: THREE.Vector3
  hit: boolean
  fadeTimer: number
}

export class ConeManager {
  public readonly group: THREE.Group
  private readonly cones: ConeInstance[] = []
  private readonly disposables: Array<{ dispose: () => void }> = []

  constructor(spline: TrackSpline) {
    this.group = new THREE.Group()

    const coneBodyGeo = new THREE.ConeGeometry(0.42, 1.05, 8)
    coneBodyGeo.translate(0, 0.58, 0)
    const stripeGeo = new THREE.CylinderGeometry(0.24, 0.31, 0.24, 8)
    stripeGeo.translate(0, 0.56, 0)
    const baseGeo = new THREE.BoxGeometry(0.92, 0.12, 0.92)
    baseGeo.translate(0, 0.06, 0)

    const orangeMat = new THREE.MeshStandardMaterial({
      color: '#F97316',
      roughness: 0.45,
      flatShading: true,
    })
    const whiteMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.4,
      flatShading: true,
    })
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#1F2937',
      roughness: 0.8,
      flatShading: true,
    })

    this.disposables.push(
      coneBodyGeo,
      stripeGeo,
      baseGeo,
      orangeMat,
      whiteMat,
      baseMat,
    )

    for (const placement of spline.definition.cones) {
      const sample = spline.getSampleByProgress(placement.ratio)
      const lateralOffset = placement.lateralRatio * (sample.width * 0.5 - 1.5)
      const worldPos = sample.position
        .clone()
        .addScaledVector(sample.right, lateralOffset)

      const mesh = new THREE.Group()
      const body = new THREE.Mesh(coneBodyGeo, orangeMat)
      body.castShadow = true
      const stripe = new THREE.Mesh(stripeGeo, whiteMat)
      const base = new THREE.Mesh(baseGeo, baseMat)
      base.castShadow = true
      mesh.add(base, body, stripe)
      mesh.position.copy(worldPos)

      this.group.add(mesh)
      this.cones.push({
        mesh,
        basePos: worldPos.clone(),
        pos: worldPos.clone(),
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        hit: false,
        fadeTimer: 0,
      })
    }
  }

  public reset(): void {
    for (const c of this.cones) {
      c.hit = false
      c.fadeTimer = 0
      c.pos.copy(c.basePos)
      c.vel.set(0, 0, 0)
      c.angVel.set(0, 0, 0)
      c.mesh.position.copy(c.basePos)
      c.mesh.rotation.set(0, 0, 0)
      c.mesh.scale.setScalar(1)
      c.mesh.visible = true
    }
  }

  public update(
    car: CarState,
    dt: number,
    onConeHit: (position: THREE.Vector3) => void,
  ): void {
    const hitRadiusSq = 2.15 * 2.15

    for (let i = 0; i < this.cones.length; i++) {
      const c = this.cones[i]
      if (!c.hit) {
        const dx = c.pos.x - car.x
        const dz = c.pos.z - car.z
        const dy = Math.abs(c.pos.y - car.y)
        if (dx * dx + dz * dz < hitRadiusSq && dy < 2.4) {
          c.hit = true
          c.fadeTimer = 2.4
          const hitPos = c.pos.clone()
          const sideSign = i % 2 === 0 ? 1 : -1
          c.vel.set(
            car.vx * 1.15 + sideSign * (4 + (i % 3) * 1.5),
            10.5 + (i % 4) * 1.6,
            car.vz * 1.15 - 3,
          )
          c.angVel.set(9 * sideSign, 7, -11 * sideSign)
          onConeHit(hitPos)
        }
      } else if (c.mesh.visible) {
        c.vel.y -= 28 * dt
        c.pos.addScaledVector(c.vel, dt)
        c.mesh.position.copy(c.pos)
        c.mesh.rotation.x += c.angVel.x * dt
        c.mesh.rotation.y += c.angVel.y * dt
        c.mesh.rotation.z += c.angVel.z * dt

        c.fadeTimer -= dt
        if (c.fadeTimer < 0.45) {
          const s = Math.max(0.01, c.fadeTimer / 0.45)
          c.mesh.scale.setScalar(s)
        }
        if (c.fadeTimer <= 0 || c.pos.y < -3) {
          c.mesh.visible = false
        }
      }
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose()
    }
  }
}
