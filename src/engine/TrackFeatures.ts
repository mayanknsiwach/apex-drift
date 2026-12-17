import * as THREE from 'three'
import type { CarState, PropKind } from '../types/game'
import type { TrackSpline } from './TrackSpline'

export interface PropHitInfo {
  position: THREE.Vector3
  kind: PropKind
  shardColor: string
}

interface PropInstance {
  mesh: THREE.Group
  kind: PropKind
  shardColor: string
  basePos: THREE.Vector3
  baseRotY: number
  pos: THREE.Vector3
  vel: THREE.Vector3
  angVel: THREE.Vector3
  hit: boolean
  fadeTimer: number
}

function surfaceToPropKind(surface: string, idx: number): PropKind {
  switch (surface) {
    case 'DIRT':
      return 'CRATE'
    case 'ASPHALT':
      return 'BARREL'
    case 'ICE':
      return 'ICE_CRYSTAL'
    case 'LIMESTONE':
    default:
      return idx % 3 === 1 ? 'BARRIER' : 'CONE'
  }
}

function getShardColor(kind: PropKind): string {
  switch (kind) {
    case 'CRATE':
      return '#D97706'
    case 'BARREL':
      return '#EF4444'
    case 'ICE_CRYSTAL':
      return '#BAE6FD'
    case 'BARRIER':
      return '#F97316'
    case 'CONE':
    default:
      return '#FB923C'
  }
}

export class TrackFeatures {
  public readonly group: THREE.Group
  public readonly totalProps: number
  private readonly props: PropInstance[] = []
  private readonly disposables: Array<{ dispose: () => void }> = []

  constructor(spline: TrackSpline) {
    this.group = new THREE.Group()

    // Shared Geometries
    const coneBodyGeo = new THREE.ConeGeometry(0.42, 1.05, 8)
    coneBodyGeo.translate(0, 0.58, 0)
    const coneStripeGeo = new THREE.CylinderGeometry(0.24, 0.31, 0.24, 8)
    coneStripeGeo.translate(0, 0.56, 0)
    const coneBaseGeo = new THREE.BoxGeometry(0.92, 0.12, 0.92)
    coneBaseGeo.translate(0, 0.06, 0)

    const barrierBoardGeo = new THREE.BoxGeometry(2.1, 0.65, 0.18)
    barrierBoardGeo.translate(0, 0.68, 0)
    const barrierStripeGeo = new THREE.BoxGeometry(0.42, 0.66, 0.2)
    barrierStripeGeo.translate(0, 0.68, 0)
    const barrierLegGeo = new THREE.BoxGeometry(0.14, 0.72, 0.55)
    barrierLegGeo.translate(0, 0.36, 0)

    const crateGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15)
    crateGeo.translate(0, 0.575, 0)
    const crateTrimGeo = new THREE.BoxGeometry(1.21, 0.22, 1.21)
    crateTrimGeo.translate(0, 0.58, 0)

    const barrelGeo = new THREE.CylinderGeometry(0.48, 0.48, 1.22, 10)
    barrelGeo.translate(0, 0.61, 0)
    const barrelStripeGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 10)
    barrelStripeGeo.translate(0, 0.62, 0)

    const crystalGeo = new THREE.OctahedronGeometry(0.68, 0)
    crystalGeo.scale(0.75, 1.55, 0.75)
    crystalGeo.translate(0, 0.85, 0)
    const crystalSmallGeo = new THREE.OctahedronGeometry(0.44, 0)
    crystalSmallGeo.scale(0.7, 1.35, 0.7)
    crystalSmallGeo.translate(0, 0.48, 0)

    const icePatchGeo = new THREE.CircleGeometry(1, 22)
    icePatchGeo.rotateX(-Math.PI / 2)

    // Shared Materials (bright sunlit daylight)
    const orangeMat = new THREE.MeshStandardMaterial({
      color: '#F97316',
      roughness: 0.45,
      flatShading: true,
    })
    const whiteMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.38,
      flatShading: true,
    })
    const darkMat = new THREE.MeshStandardMaterial({
      color: '#1F2937',
      roughness: 0.8,
      flatShading: true,
    })
    const crateMat = new THREE.MeshStandardMaterial({
      color: '#B45309',
      roughness: 0.86,
      flatShading: true,
    })
    const crateTrimMat = new THREE.MeshStandardMaterial({
      color: '#FDE68A',
      roughness: 0.78,
      flatShading: true,
    })
    const barrelMat = new THREE.MeshStandardMaterial({
      color: '#EF4444',
      roughness: 0.42,
      metalness: 0.15,
      flatShading: true,
    })
    const iceCrystalMat = new THREE.MeshStandardMaterial({
      color: '#7DD3FC',
      emissive: new THREE.Color('#BAE6FD'),
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.1,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    })
    const icePatchMat = new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: new THREE.Color('#E0F2FE'),
      emissiveIntensity: 0.32,
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })

    this.disposables.push(
      coneBodyGeo,
      coneStripeGeo,
      coneBaseGeo,
      barrierBoardGeo,
      barrierStripeGeo,
      barrierLegGeo,
      crateGeo,
      crateTrimGeo,
      barrelGeo,
      barrelStripeGeo,
      crystalGeo,
      crystalSmallGeo,
      icePatchGeo,
      orangeMat,
      whiteMat,
      darkMat,
      crateMat,
      crateTrimMat,
      barrelMat,
      iceCrystalMat,
      icePatchMat,
    )

    // 1. Build Ice Slick Patch decals cleanly on tracks defining them
    const icePatches = spline.definition.icePatches ?? []
    for (const patch of icePatches) {
      const sample = spline.getSampleByProgress(patch.ratio)
      const latOffset = patch.lateralRatio * (sample.width * 0.5 - 2.0)
      const pos = sample.position.clone().addScaledVector(sample.right, latOffset)
      const mesh = new THREE.Mesh(icePatchGeo, icePatchMat)
      mesh.position.set(pos.x, pos.y + 0.04, pos.z)
      mesh.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z)
      mesh.scale.set(patch.radiusWidth ?? 4.8, 1, patch.radiusLength ?? 9.5)
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    // 2. Build Biome-Specific Smashable Prop Clusters (8-12 clusters, up to 2 props per cluster)
    const placements = spline.definition.cones
    for (let idx = 0; idx < placements.length; idx++) {
      const placement = placements[idx]
      const sample = spline.getSampleByProgress(placement.ratio)
      const kind = surfaceToPropKind(sample.surface, idx)
      const baseLat = placement.lateralRatio * (sample.width * 0.5 - 1.6)
      const baseYaw = Math.atan2(sample.tangent.x, sample.tangent.z)

      // Spawn a crisp 2-prop cluster on alternating apexes for tactile multi-hit crunches
      const offsets: Array<{ right: number; fwd: number }> =
        idx % 2 === 0
          ? [{ right: 0, fwd: 0 }]
          : [
              { right: -0.65, fwd: 0 },
              { right: 0.65, fwd: 1.35 },
            ]

      for (const off of offsets) {
        const worldPos = sample.position
          .clone()
          .addScaledVector(sample.right, baseLat + off.right)
          .addScaledVector(sample.tangent, off.fwd)

        const mesh = new THREE.Group()
        if (kind === 'CONE') {
          const body = new THREE.Mesh(coneBodyGeo, orangeMat)
          body.castShadow = false
          const stripe = new THREE.Mesh(coneStripeGeo, whiteMat)
          const base = new THREE.Mesh(coneBaseGeo, darkMat)
          base.castShadow = false
          mesh.add(base, body, stripe)
        } else if (kind === 'BARRIER') {
          const board = new THREE.Mesh(barrierBoardGeo, orangeMat)
          board.castShadow = false
          const stripeL = new THREE.Mesh(barrierStripeGeo, whiteMat)
          stripeL.position.x = -0.58
          const stripeR = new THREE.Mesh(barrierStripeGeo, whiteMat)
          stripeR.position.x = 0.58
          const legL = new THREE.Mesh(barrierLegGeo, darkMat)
          legL.position.x = -0.78
          const legR = new THREE.Mesh(barrierLegGeo, darkMat)
          legR.position.x = 0.78
          mesh.add(board, stripeL, stripeR, legL, legR)
        } else if (kind === 'CRATE') {
          const body = new THREE.Mesh(crateGeo, crateMat)
          body.castShadow = false
          const trimTop = new THREE.Mesh(crateTrimGeo, crateTrimMat)
          trimTop.position.y = 0.25
          const trimBot = new THREE.Mesh(crateTrimGeo, crateTrimMat)
          trimBot.position.y = -0.25
          mesh.add(body, trimTop, trimBot)
        } else if (kind === 'BARREL') {
          const body = new THREE.Mesh(barrelGeo, barrelMat)
          body.castShadow = false
          const band = new THREE.Mesh(barrelStripeGeo, whiteMat)
          mesh.add(body, band)
        } else {
          const mainSpike = new THREE.Mesh(crystalGeo, iceCrystalMat)
          mainSpike.castShadow = false
          const sideA = new THREE.Mesh(crystalSmallGeo, iceCrystalMat)
          sideA.position.set(-0.42, 0, 0.22)
          sideA.rotation.z = 0.28
          const sideB = new THREE.Mesh(crystalSmallGeo, iceCrystalMat)
          sideB.position.set(0.38, 0, -0.2)
          sideB.rotation.z = -0.24
          mesh.add(mainSpike, sideA, sideB)
        }

        mesh.position.copy(worldPos)
        mesh.rotation.y = baseYaw
        this.group.add(mesh)

        this.props.push({
          mesh,
          kind,
          shardColor: getShardColor(kind),
          basePos: worldPos.clone(),
          baseRotY: baseYaw,
          pos: worldPos.clone(),
          vel: new THREE.Vector3(),
          angVel: new THREE.Vector3(),
          hit: false,
          fadeTimer: 0,
        })
      }
    }

    this.totalProps = this.props.length
  }

  public reset(): void {
    for (const p of this.props) {
      p.hit = false
      p.fadeTimer = 0
      p.pos.copy(p.basePos)
      p.vel.set(0, 0, 0)
      p.angVel.set(0, 0, 0)
      p.mesh.position.copy(p.basePos)
      p.mesh.rotation.set(0, p.baseRotY, 0)
      p.mesh.scale.setScalar(1)
      p.mesh.visible = true
    }
  }

  public update(
    car: CarState,
    dt: number,
    onPropHit: (info: PropHitInfo) => void,
  ): void {
    const hitRadiusSq = 2.25 * 2.25

    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i]
      if (!p.hit) {
        const dx = p.pos.x - car.x
        const dz = p.pos.z - car.z
        const dy = Math.abs(p.pos.y - car.y)
        if (dx * dx + dz * dz < hitRadiusSq && dy < 2.4) {
          p.hit = true
          p.fadeTimer = 2.4
          const sideSign = i % 2 === 0 ? 1 : -1
          p.vel.set(
            car.vx * 1.18 + sideSign * (4.5 + (i % 3) * 1.4),
            11.0 + (i % 4) * 1.5,
            car.vz * 1.18 - 2.5,
          )
          p.angVel.set(9.5 * sideSign, 7.5, -11.5 * sideSign)
          onPropHit({
            position: p.pos.clone(),
            kind: p.kind,
            shardColor: p.shardColor,
          })
        }
      } else if (p.mesh.visible) {
        p.vel.y -= 28 * dt
        p.pos.addScaledVector(p.vel, dt)
        p.mesh.position.copy(p.pos)
        p.mesh.rotation.x += p.angVel.x * dt
        p.mesh.rotation.y += p.angVel.y * dt
        p.mesh.rotation.z += p.angVel.z * dt

        p.fadeTimer -= dt
        if (p.fadeTimer < 0.45) {
          p.mesh.scale.setScalar(Math.max(0.01, p.fadeTimer / 0.45))
        }
        if (p.fadeTimer <= 0 || p.pos.y < -3) {
          p.mesh.visible = false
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
