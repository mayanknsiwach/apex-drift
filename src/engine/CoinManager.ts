import * as THREE from 'three'
import type { CarState } from '../types/game'
import type { TrackSpline } from './TrackSpline'

interface CoinInstance {
  mesh: THREE.Group
  basePos: THREE.Vector3
  collected: boolean
}

export class CoinManager {
  public readonly group: THREE.Group
  private readonly coins: CoinInstance[] = []
  private readonly disposables: Array<{ dispose: () => void }> = []

  constructor(spline: TrackSpline) {
    this.group = new THREE.Group()

    const outerGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.16, 12)
    outerGeo.rotateX(Math.PI / 2)
    const innerGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.2, 10)
    innerGeo.rotateX(Math.PI / 2)

    const goldMat = new THREE.MeshStandardMaterial({
      color: '#FBBF24',
      emissive: new THREE.Color('#D97706'),
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.55,
      flatShading: true,
    })
    const highlightMat = new THREE.MeshStandardMaterial({
      color: '#FEF08A',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.4,
      flatShading: true,
    })

    this.disposables.push(outerGeo, innerGeo, goldMat, highlightMat)

    for (const placement of spline.definition.coins) {
      const sample = spline.getSampleByProgress(placement.ratio)
      const lateralOffset = placement.lateralRatio * (sample.width * 0.5 - 1.4)
      const worldPos = sample.position
        .clone()
        .addScaledVector(sample.right, lateralOffset)
      worldPos.y += 1.05 + (placement.yOffset ?? 0)

      const mesh = new THREE.Group()
      const outer = new THREE.Mesh(outerGeo, goldMat)
      outer.castShadow = false
      const inner = new THREE.Mesh(innerGeo, highlightMat)
      mesh.add(outer, inner)
      mesh.position.copy(worldPos)

      this.group.add(mesh)
      this.coins.push({
        mesh,
        basePos: worldPos,
        collected: false,
      })
    }
  }

  public reset(): void {
    for (const c of this.coins) {
      c.collected = false
      c.mesh.position.copy(c.basePos)
      c.mesh.visible = true
    }
  }

  public update(
    car: CarState,
    elapsedTime: number,
    isRacing: boolean,
    onCollect: (position: THREE.Vector3) => void,
  ): void {
    const pickupRadiusSq = 2.4 * 2.4

    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i]
      if (c.collected) continue

      c.mesh.rotation.y = elapsedTime * 2.8 + i * 0.55
      c.mesh.position.y = c.basePos.y + Math.sin(elapsedTime * 3.4 + i * 0.7) * 0.18

      if (isRacing) {
        const dx = c.basePos.x - car.x
        const dz = c.basePos.z - car.z
        const dy = c.basePos.y - (car.y + 0.9)
        if (dx * dx + dz * dz < pickupRadiusSq && Math.abs(dy) < 2.8) {
          c.collected = true
          c.mesh.visible = false
          onCollect(c.basePos)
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
