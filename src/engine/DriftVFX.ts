import * as THREE from 'three'
import { getSurfaceProfile } from '../config/surfaces'
import type { CarState } from '../types/game'

const MAX_SKID_SEGMENTS = 700
const MAX_PUFFS = 128
const MAX_SPARKS = 40
const MAX_DEBRIS = 80
const MAX_SPLASH_DROPS = 30
const SKID_WIDTH = 0.38

interface PuffParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
  baseScale: number
}

interface SparkParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
}

interface SplashDropParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
}

export class DriftVFX {
  public readonly group: THREE.Group

  // Seamless edge-connected twin skid ribbon buffers
  private readonly skidGeo: THREE.BufferGeometry
  private readonly skidPosAttr: THREE.BufferAttribute
  private readonly skidMat: THREE.MeshBasicMaterial
  private readonly skidPositions: Float32Array
  private skidHead = 0
  private hasPrevTires = false
  private readonly prevLeftCenter = new THREE.Vector3()
  private readonly prevLeftA = new THREE.Vector3()
  private readonly prevLeftB = new THREE.Vector3()
  private readonly prevRightA = new THREE.Vector3()
  private readonly prevRightB = new THREE.Vector3()

  // Low-poly drift, boost & landing dust puff pool
  private readonly puffMesh: THREE.InstancedMesh
  private readonly puffs: PuffParticle[] = []
  private puffHead = 0
  private driftPuffTimer = 0
  private boostPuffTimer = 0

  // Curb-scrape sparks pool (40 particles)
  private readonly sparkMesh: THREE.InstancedMesh
  private readonly sparks: SparkParticle[] = []
  private sparkHead = 0
  private readonly sparkTarget = new THREE.Vector3()
  private tailSparkTimer = 0
  private iceSprayTimer = 0
  private readonly tmpLeftCenter = new THREE.Vector3()
  private readonly tmpRightCenter = new THREE.Vector3()
  private readonly tmpCurrLA = new THREE.Vector3()
  private readonly tmpCurrLB = new THREE.Vector3()
  private readonly tmpCurrRA = new THREE.Vector3()
  private readonly tmpCurrRB = new THREE.Vector3()
  private readonly tmpColor = new THREE.Color()

  // Smashable prop debris shard pool (80 low-poly color-matched shards)
  private readonly debrisMesh: THREE.InstancedMesh
  private readonly debris: SparkParticle[] = []
  private debrisHead = 0

  // Ocean splash droplets pool (30 particles) + expanding white foam ring
  private readonly splashMesh: THREE.InstancedMesh
  private readonly splashDrops: SplashDropParticle[] = []
  private readonly foamRing: THREE.Mesh
  private readonly foamRingMat: THREE.MeshBasicMaterial
  private foamAge = -1
  private readonly foamDuration = 0.55

  private readonly dummy = new THREE.Object3D()

  // Dotted orange aim-tether line + road target ring
  private readonly tetherLine: THREE.Line
  private readonly tetherGeo: THREE.BufferGeometry
  private readonly tetherPosAttr: THREE.BufferAttribute
  private readonly tetherRing: THREE.Mesh

  private readonly disposables: Array<{ dispose: () => void }> = []

  constructor() {
    this.group = new THREE.Group()

    // 1. Pooled Continuous Twin Tire Skid Ribbons
    const vertCount = MAX_SKID_SEGMENTS * 4
    this.skidPositions = new Float32Array(vertCount * 3)
    const indices = new Uint16Array(MAX_SKID_SEGMENTS * 6)
    for (let i = 0; i < MAX_SKID_SEGMENTS; i++) {
      const v = i * 4
      const idx = i * 6
      indices[idx] = v
      indices[idx + 1] = v + 1
      indices[idx + 2] = v + 2
      indices[idx + 3] = v
      indices[idx + 4] = v + 2
      indices[idx + 5] = v + 3
    }

    this.skidGeo = new THREE.BufferGeometry()
    this.skidPosAttr = new THREE.BufferAttribute(this.skidPositions, 3)
    this.skidPosAttr.setUsage(THREE.DynamicDrawUsage)
    this.skidGeo.setAttribute('position', this.skidPosAttr)
    this.skidGeo.setIndex(new THREE.BufferAttribute(indices, 1))

    this.skidMat = new THREE.MeshBasicMaterial({
      color: '#1F2937',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })

    const skidMesh = new THREE.Mesh(this.skidGeo, this.skidMat)
    skidMesh.frustumCulled = false
    this.group.add(skidMesh)
    this.disposables.push(this.skidGeo, this.skidMat)

    // 2. Pooled Low-Poly Spherical Tire Smoke, Boost & Landing Dust Puffs
    const puffGeo = new THREE.IcosahedronGeometry(0.46, 1)
    const puffMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.92,
      flatShading: true,
    })
    this.puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, MAX_PUFFS)
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.puffMesh.frustumCulled = false

    const initColor = new THREE.Color('#F8FAFC')
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.puffs.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.55,
        baseScale: 1,
      })
      this.dummy.position.set(0, -100, 0)
      this.dummy.scale.setScalar(0.001)
      this.dummy.updateMatrix()
      this.puffMesh.setMatrixAt(i, this.dummy.matrix)
      this.puffMesh.setColorAt(i, initColor)
    }
    this.group.add(this.puffMesh)
    this.disposables.push(puffGeo, puffMat)

    // 3. Curb-Scrape Sparks Pool (40 bright golden-amber streaks)
    const sparkGeo = new THREE.BoxGeometry(0.075, 0.075, 0.52)
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#FDE047' })
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS)
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.sparkMesh.frustumCulled = false

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.25,
      })
      this.dummy.position.set(0, -100, 0)
      this.dummy.scale.setScalar(0.001)
      this.dummy.updateMatrix()
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.group.add(this.sparkMesh)
    this.disposables.push(sparkGeo, sparkMat)

    // 3B. Pooled Color-Matched Smashable Prop Debris Shards (80 shards)
    const debrisGeo = new THREE.DodecahedronGeometry(0.22, 0)
    const debrisMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.72,
      flatShading: true,
    })
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS)
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.debrisMesh.frustumCulled = false

    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.55,
      })
      this.dummy.position.set(0, -100, 0)
      this.dummy.scale.setScalar(0.001)
      this.dummy.updateMatrix()
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix)
      this.debrisMesh.setColorAt(i, initColor)
    }
    this.group.add(this.debrisMesh)
    this.disposables.push(debrisGeo, debrisMat)

    // 4. Ocean Splash Burst (30 low-poly droplet cubes + expanding foam ring)
    const dropGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36)
    const dropMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.35,
      flatShading: true,
    })
    this.splashMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_SPLASH_DROPS)
    this.splashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.splashMesh.frustumCulled = false

    const dropWhite = new THREE.Color('#FFFFFF')
    const dropAqua = new THREE.Color('#38BDF8')
    for (let i = 0; i < MAX_SPLASH_DROPS; i++) {
      this.splashDrops.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.65,
      })
      this.dummy.position.set(0, -100, 0)
      this.dummy.scale.setScalar(0.001)
      this.dummy.updateMatrix()
      this.splashMesh.setMatrixAt(i, this.dummy.matrix)
      this.splashMesh.setColorAt(i, i % 2 === 0 ? dropWhite : dropAqua)
    }
    if (this.splashMesh.instanceColor) {
      this.splashMesh.instanceColor.needsUpdate = true
    }

    const foamGeo = new THREE.RingGeometry(0.7, 1.35, 24)
    foamGeo.rotateX(-Math.PI / 2)
    this.foamRingMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.foamRing = new THREE.Mesh(foamGeo, this.foamRingMat)
    this.foamRing.visible = false
    this.group.add(this.splashMesh, this.foamRing)
    this.disposables.push(dropGeo, dropMat, foamGeo, this.foamRingMat)

    // 5. Crisp Dotted Orange Aim-Tether Line & Target Ring
    this.tetherGeo = new THREE.BufferGeometry()
    const lineBuf = new Float32Array(6)
    this.tetherPosAttr = new THREE.BufferAttribute(lineBuf, 3)
    this.tetherPosAttr.setUsage(THREE.DynamicDrawUsage)
    this.tetherGeo.setAttribute('position', this.tetherPosAttr)

    const tetherMat = new THREE.LineDashedMaterial({
      color: '#F97316',
      dashSize: 0.95,
      gapSize: 0.55,
      transparent: true,
      opacity: 0.92,
    })
    this.tetherLine = new THREE.Line(this.tetherGeo, tetherMat)
    this.tetherLine.frustumCulled = false
    this.tetherLine.visible = false

    const ringGeo = new THREE.RingGeometry(0.55, 0.88, 16)
    ringGeo.rotateX(-Math.PI / 2)
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#F97316',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    })
    this.tetherRing = new THREE.Mesh(ringGeo, ringMat)
    this.tetherRing.visible = false

    this.group.add(this.tetherLine, this.tetherRing)
    this.disposables.push(this.tetherGeo, tetherMat, ringGeo, ringMat)
  }

  public reset(): void {
    this.hasPrevTires = false
    this.skidHead = 0
    this.skidPositions.fill(0)
    this.skidPosAttr.needsUpdate = true

    this.dummy.rotation.set(0, 0, 0)
    this.dummy.position.set(0, -100, 0)
    this.dummy.scale.setScalar(0.001)
    this.dummy.updateMatrix()

    for (let i = 0; i < MAX_PUFFS; i++) {
      this.puffs[i].active = false
      this.puffMesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.puffMesh.instanceMatrix.needsUpdate = true

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks[i].active = false
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true

    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris[i].active = false
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true

    for (let i = 0; i < MAX_SPLASH_DROPS; i++) {
      this.splashDrops[i].active = false
      this.splashMesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.splashMesh.instanceMatrix.needsUpdate = true

    this.foamAge = -1
    this.foamRing.visible = false
    this.puffHead = 0
    this.sparkHead = 0
    this.debrisHead = 0
    this.driftPuffTimer = 0
    this.boostPuffTimer = 0
    this.tailSparkTimer = 0
    this.iceSprayTimer = 0
    this.tetherLine.visible = false
    this.tetherRing.visible = false
  }

  public breakSkidRibbon(): void {
    this.hasPrevTires = false
  }

  public spawnExternalPuff(
    x: number,
    y: number,
    z: number,
    colorHex = '#F8FAFC',
  ): void {
    this.spawnPuff(
      x + (Math.random() - 0.5) * 1.1,
      y + 0.25,
      z + (Math.random() - 0.5) * 1.1,
      (Math.random() - 0.5) * 1.8,
      1.2 + Math.random() * 0.9,
      (Math.random() - 0.5) * 1.8,
      colorHex,
      0.55,
      0.88,
    )
  }

  public spawnCoinSparkles(pos: THREE.Vector3): void {
    for (let i = 0; i < 8; i++) {
      const idx = this.sparkHead
      this.sparkHead = (this.sparkHead + 1) % MAX_SPARKS
      const sp = this.sparks[idx]
      const angle = (i / 8) * Math.PI * 2
      sp.active = true
      sp.x = pos.x
      sp.y = pos.y
      sp.z = pos.z
      sp.vx = Math.cos(angle) * (4.2 + Math.random() * 2.5)
      sp.vy = 3.5 + Math.random() * 3.5
      sp.vz = Math.sin(angle) * (4.2 + Math.random() * 2.5)
      sp.age = 0
      sp.life = 0.28 + Math.random() * 0.1
    }
  }

  public spawnPropDebris(
    pos: THREE.Vector3,
    carVx: number,
    carVz: number,
    colorHex: string,
  ): void {
    this.tmpColor.set(colorHex)
    const count = 7
    for (let i = 0; i < count; i++) {
      const idx = this.debrisHead
      this.debrisHead = (this.debrisHead + 1) % MAX_DEBRIS
      const d = this.debris[idx]
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5
      d.active = true
      d.x = pos.x + (Math.random() - 0.5) * 0.55
      d.y = pos.y + 0.45 + Math.random() * 0.35
      d.z = pos.z + (Math.random() - 0.5) * 0.55
      d.vx = carVx * 0.65 + Math.cos(angle) * (4.5 + Math.random() * 4.5)
      d.vy = 5.5 + Math.random() * 6.5
      d.vz = carVz * 0.65 + Math.sin(angle) * (4.5 + Math.random() * 4.5)
      d.age = 0
      d.life = 0.52 + Math.random() * 0.25
      this.debrisMesh.setColorAt(idx, this.tmpColor)
    }
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true
    }
  }

  public spawnWallScrapeSparks(
    pos: THREE.Vector3,
    carVx: number,
    carVz: number,
    intensity: number,
  ): void {
    const count = Math.round(3 + intensity * 4)
    for (let i = 0; i < count; i++) {
      const idx = this.sparkHead
      this.sparkHead = (this.sparkHead + 1) % MAX_SPARKS
      const sp = this.sparks[idx]
      sp.active = true
      sp.x = pos.x + (Math.random() - 0.5) * 0.4
      sp.y = pos.y + Math.random() * 0.35
      sp.z = pos.z + (Math.random() - 0.5) * 0.4
      sp.vx = -carVx * 0.38 + (Math.random() - 0.5) * 7.5
      sp.vy = 2.5 + Math.random() * 4.5
      sp.vz = -carVz * 0.38 + (Math.random() - 0.5) * 7.5
      sp.age = 0
      sp.life = 0.2 + Math.random() * 0.12
    }
  }

  public spawnLandingDust(pos: THREE.Vector3, impactSpeed: number): void {
    const count = 12
    const speedScale = Math.min(1.5, Math.max(0.7, impactSpeed / 12))
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.25
      const radialSpeed = (3.4 + Math.random() * 2.2) * speedScale
      const offsetR = 1.25
      this.spawnPuff(
        pos.x + Math.cos(angle) * offsetR,
        pos.y + 0.16,
        pos.z + Math.sin(angle) * offsetR,
        Math.cos(angle) * radialSpeed,
        1.1 + Math.random() * 0.9,
        Math.sin(angle) * radialSpeed,
        '#EFE8D8',
        0.48,
        0.95 * speedScale,
      )
    }
  }

  public triggerWaterSplash(pos: THREE.Vector3): void {
    this.foamAge = 0
    this.foamRing.position.set(pos.x, 0.08, pos.z)
    this.foamRing.scale.setScalar(1.0)
    this.foamRingMat.opacity = 0.9
    this.foamRing.visible = true

    for (let i = 0; i < MAX_SPLASH_DROPS; i++) {
      const d = this.splashDrops[i]
      const angle = (i / MAX_SPLASH_DROPS) * Math.PI * 2 + Math.random() * 0.4
      const radial = 2.8 + Math.random() * 5.8
      d.active = true
      d.x = pos.x + Math.cos(angle) * 0.6
      d.y = 0.25
      d.z = pos.z + Math.sin(angle) * 0.6
      d.vx = Math.cos(angle) * radial
      d.vy = 6.5 + Math.random() * 7.5
      d.vz = Math.sin(angle) * radial
      d.age = 0
      d.life = 0.55 + Math.random() * 0.25
    }
  }

  public update(
    car: CarState,
    aimTarget: { x: number; z: number } | null,
    isRacing: boolean,
    dt: number,
  ): void {
    // 1. Update Dotted Orange Aim-Tether
    if (isRacing && aimTarget && car.respawnTimer <= 0) {
      const yLine = car.y + 0.35
      this.tetherPosAttr.setXYZ(0, car.x, yLine, car.z)
      this.tetherPosAttr.setXYZ(1, aimTarget.x, yLine, aimTarget.z)
      this.tetherPosAttr.needsUpdate = true
      this.tetherLine.computeLineDistances()
      this.tetherLine.visible = true

      this.tetherRing.position.set(aimTarget.x, car.y + 0.14, aimTarget.z)
      this.tetherRing.visible = true
    } else {
      this.tetherLine.visible = false
      this.tetherRing.visible = false
    }

    const sinY = Math.sin(car.yaw)
    const cosY = Math.cos(car.yaw)
    const fwdX = sinY
    const fwdZ = cosY
    const rightX = -cosY
    const rightZ = sinY

    const rearCenterX = car.x - fwdX * 1.28
    const rearCenterZ = car.z - fwdZ * 1.28
    const tireY = car.y + 0.055

    const leftCenter = this.tmpLeftCenter.set(
      rearCenterX - rightX * 0.96,
      tireY,
      rearCenterZ - rightZ * 0.96,
    )
    const rightCenter = this.tmpRightCenter.set(
      rearCenterX + rightX * 0.96,
      tireY,
      rearCenterZ + rightZ * 0.96,
    )

    const surfProfile = getSurfaceProfile(car.activeSurface)
    this.skidMat.color.set(surfProfile.skidColor)
    this.skidMat.opacity = surfProfile.skidOpacity

    const isCornerDrifting =
      isRacing &&
      car.isGrounded &&
      car.respawnTimer <= 0 &&
      car.speed > 12 &&
      (Math.abs(car.visualDriftAngle) > 0.14 || Math.abs(car.lateralSpeed) > 2.2)

    // 2. Seamless Connected Twin Skid Ribbons
    if (isCornerDrifting) {
      const hw = SKID_WIDTH * 0.5
      const vLen = Math.hypot(car.vx, car.vz)
      const perpX = vLen > 1 ? -car.vz / vLen : rightX
      const perpZ = vLen > 1 ? car.vx / vLen : rightZ

      const currLA = this.tmpCurrLA.set(
        leftCenter.x - perpX * hw,
        tireY,
        leftCenter.z - perpZ * hw,
      )
      const currLB = this.tmpCurrLB.set(
        leftCenter.x + perpX * hw,
        tireY,
        leftCenter.z + perpZ * hw,
      )
      const currRA = this.tmpCurrRA.set(
        rightCenter.x - perpX * hw,
        tireY,
        rightCenter.z - perpZ * hw,
      )
      const currRB = this.tmpCurrRB.set(
        rightCenter.x + perpX * hw,
        tireY,
        rightCenter.z + perpZ * hw,
      )

      if (this.hasPrevTires) {
        const distSq = this.prevLeftCenter.distanceToSquared(leftCenter)
        if (distSq > 0.015 && distSq < 20) {
          this.emitConnectedQuad(this.prevLeftA, this.prevLeftB, currLA, currLB)
          this.emitConnectedQuad(this.prevRightA, this.prevRightB, currRA, currRB)
          this.prevLeftCenter.copy(leftCenter)
          this.prevLeftA.copy(currLA)
          this.prevLeftB.copy(currLB)
          this.prevRightA.copy(currRA)
          this.prevRightB.copy(currRB)
        }
      } else {
        this.prevLeftCenter.copy(leftCenter)
        this.prevLeftA.copy(currLA)
        this.prevLeftB.copy(currLB)
        this.prevRightA.copy(currRA)
        this.prevRightB.copy(currRB)
        this.hasPrevTires = true
      }
    } else {
      this.hasPrevTires = false
    }

    // 3. Surface-calibrated Tire-Smoke / Thick Dirt Plumes / Ice Snow Spray
    if (isCornerDrifting) {
      const isDirt = car.activeSurface === 'DIRT'
      const isIce = surfProfile.iceSpray || car.isOnIcePatch
      const interval = isDirt ? 0.032 : 0.042
      const puffScale = isDirt ? 1.38 : isIce ? 1.12 : 1.05
      const puffLife = isDirt ? 0.72 : 0.62

      this.driftPuffTimer += dt
      while (this.driftPuffTimer >= interval) {
        this.driftPuffTimer -= interval
        this.spawnPuff(
          leftCenter.x,
          tireY + 0.24,
          leftCenter.z,
          -car.vx * 0.12 + (Math.random() - 0.5) * 2.2,
          1.5 + Math.random() * 1.2,
          -car.vz * 0.12 + (Math.random() - 0.5) * 2.2,
          surfProfile.puffColor,
          puffLife,
          puffScale,
        )
        this.spawnPuff(
          rightCenter.x,
          tireY + 0.24,
          rightCenter.z,
          -car.vx * 0.12 + (Math.random() - 0.5) * 2.2,
          1.5 + Math.random() * 1.2,
          -car.vz * 0.12 + (Math.random() - 0.5) * 2.2,
          surfProfile.puffColor,
          puffLife,
          puffScale,
        )
      }
    } else {
      this.driftPuffTimer = 0
    }

    // 3B. Harbor Asphalt High-Speed Drift Tail Sparks
    if (
      isRacing &&
      car.isGrounded &&
      car.respawnTimer <= 0 &&
      surfProfile.highSpeedSparks &&
      car.isDrifting &&
      car.speed > 26.5
    ) {
      this.tailSparkTimer += dt
      while (this.tailSparkTimer >= 0.035) {
        this.tailSparkTimer -= 0.035
        const idx = this.sparkHead
        this.sparkHead = (this.sparkHead + 1) % MAX_SPARKS
        const sp = this.sparks[idx]
        const side = idx % 2 === 0 ? -0.9 : 0.9
        sp.active = true
        sp.x = rearCenterX + rightX * side
        sp.y = tireY + 0.15
        sp.z = rearCenterZ + rightZ * side
        sp.vx = -fwdX * 8.5 + (Math.random() - 0.5) * 4.5
        sp.vy = 2.0 + Math.random() * 3.0
        sp.vz = -fwdZ * 8.5 + (Math.random() - 0.5) * 4.5
        sp.age = 0
        sp.life = 0.22 + Math.random() * 0.1
      }
    } else {
      this.tailSparkTimer = 0
    }

    // 3C. Alpine Ice & Ice Patch Spray Particles
    if (
      isRacing &&
      car.isGrounded &&
      car.respawnTimer <= 0 &&
      car.speed > 12 &&
      (surfProfile.iceSpray || car.isOnIcePatch) &&
      (isCornerDrifting || car.isOnIcePatch)
    ) {
      this.iceSprayTimer += dt
      while (this.iceSprayTimer >= 0.048) {
        this.iceSprayTimer -= 0.048
        this.spawnPuff(
          leftCenter.x + (Math.random() - 0.5) * 0.4,
          tireY + 0.2,
          leftCenter.z + (Math.random() - 0.5) * 0.4,
          -fwdX * 2.5 + (Math.random() - 0.5) * 3.5,
          2.2 + Math.random() * 1.4,
          -fwdZ * 2.5 + (Math.random() - 0.5) * 3.5,
          car.isOnIcePatch ? '#BAE6FD' : '#FFFFFF',
          0.44,
          0.74,
        )
      }
    } else {
      this.iceSprayTimer = 0
    }

    // 4. Golden/Amber Exhaust Puffs during Turbo Boost / Boost Pads
    if (isRacing && car.isBoosting && car.respawnTimer <= 0) {
      this.boostPuffTimer += dt
      while (this.boostPuffTimer >= 0.026) {
        this.boostPuffTimer -= 0.026
        const exhaustX = car.x - fwdX * 2.4 + rightX * 0.52
        const exhaustZ = car.z - fwdZ * 2.4 + rightZ * 0.52
        this.spawnPuff(
          exhaustX,
          car.y + 0.45,
          exhaustZ,
          -fwdX * 5.0 + (Math.random() - 0.5) * 1.5,
          0.9 + Math.random() * 0.9,
          -fwdZ * 5.0 + (Math.random() - 0.5) * 1.5,
          '#FBBF24',
          0.42,
          0.95,
        )
      }
    } else {
      this.boostPuffTimer = 0
    }

    // 5. Update active puffs
    let puffsDirty = false
    for (let i = 0; i < MAX_PUFFS; i++) {
      const p = this.puffs[i]
      if (!p.active) continue
      puffsDirty = true

      p.age += dt
      if (p.age >= p.life) {
        p.active = false
        this.dummy.position.set(0, -100, 0)
        this.dummy.rotation.set(0, 0, 0)
        this.dummy.scale.setScalar(0.001)
        this.dummy.updateMatrix()
        this.puffMesh.setMatrixAt(i, this.dummy.matrix)
        continue
      }

      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      p.vx *= Math.exp(-3.2 * dt)
      p.vz *= Math.exp(-3.2 * dt)

      const t = p.age / p.life
      const scale =
        t < 0.25
          ? p.baseScale * (0.45 + (t / 0.25) * 1.15)
          : p.baseScale * 1.6 * (1 - (t - 0.25) / 0.75)

      this.dummy.position.set(p.x, p.y, p.z)
      this.dummy.rotation.set(p.age * 2.4, p.age * 1.8, 0)
      this.dummy.scale.setScalar(Math.max(0.01, scale))
      this.dummy.updateMatrix()
      this.puffMesh.setMatrixAt(i, this.dummy.matrix)
    }
    if (puffsDirty) {
      this.puffMesh.instanceMatrix.needsUpdate = true
    }

    // 6. Update Curb-Scrape Sparks
    let sparksDirty = false
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = this.sparks[i]
      if (!sp.active) continue
      sparksDirty = true

      sp.age += dt
      if (sp.age >= sp.life) {
        sp.active = false
        this.dummy.position.set(0, -100, 0)
        this.dummy.rotation.set(0, 0, 0)
        this.dummy.scale.setScalar(0.001)
        this.dummy.updateMatrix()
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix)
        continue
      }

      sp.vy -= 24 * dt
      sp.x += sp.vx * dt
      sp.y += sp.vy * dt
      sp.z += sp.vz * dt

      const t = sp.age / sp.life
      const stretch = 1.1 - t * 0.8
      this.dummy.position.set(sp.x, sp.y, sp.z)
      this.sparkTarget.set(sp.x + sp.vx, sp.y + sp.vy, sp.z + sp.vz)
      this.dummy.lookAt(this.sparkTarget)
      this.dummy.scale.set(1 - t * 0.5, 1 - t * 0.5, Math.max(0.1, stretch))
      this.dummy.updateMatrix()
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix)
    }
    if (sparksDirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true
    }

    // 6B. Update Smashable Prop Debris Shards
    let debrisDirty = false
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i]
      if (!d.active) continue
      debrisDirty = true

      d.age += dt
      if (d.age >= d.life) {
        d.active = false
        this.dummy.position.set(0, -100, 0)
        this.dummy.rotation.set(0, 0, 0)
        this.dummy.scale.setScalar(0.001)
        this.dummy.updateMatrix()
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix)
        continue
      }

      d.vy -= 26 * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.z += d.vz * dt

      const t = d.age / d.life
      this.dummy.position.set(d.x, d.y, d.z)
      this.dummy.rotation.set(d.age * 8.5, d.age * 6.5, d.age * 5.2)
      this.dummy.scale.setScalar(Math.max(0.05, 1.15 - t * 0.9))
      this.dummy.updateMatrix()
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix)
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true
    }

    // 7. Update Ocean Splash Droplets & Foam Ring
    let splashDirty = false
    for (let i = 0; i < MAX_SPLASH_DROPS; i++) {
      const d = this.splashDrops[i]
      if (!d.active) continue
      splashDirty = true

      d.age += dt
      if (d.age >= d.life || d.y < -0.5) {
        d.active = false
        this.dummy.position.set(0, -100, 0)
        this.dummy.rotation.set(0, 0, 0)
        this.dummy.scale.setScalar(0.001)
        this.dummy.updateMatrix()
        this.splashMesh.setMatrixAt(i, this.dummy.matrix)
        continue
      }

      d.vy -= 26 * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.z += d.vz * dt

      const t = d.age / d.life
      this.dummy.position.set(d.x, d.y, d.z)
      this.dummy.rotation.set(d.age * 5, d.age * 3.5, 0)
      this.dummy.scale.setScalar(Math.max(0.05, 1.1 - t * 0.7))
      this.dummy.updateMatrix()
      this.splashMesh.setMatrixAt(i, this.dummy.matrix)
    }
    if (splashDirty) {
      this.splashMesh.instanceMatrix.needsUpdate = true
    }

    if (this.foamAge >= 0) {
      this.foamAge += dt
      const t = this.foamAge / this.foamDuration
      if (t >= 1) {
        this.foamAge = -1
        this.foamRing.visible = false
      } else {
        this.foamRing.scale.setScalar(1 + t * 5.0)
        this.foamRingMat.opacity = 0.9 * (1 - t)
      }
    }
  }

  private emitConnectedQuad(
    prevA: THREE.Vector3,
    prevB: THREE.Vector3,
    currA: THREE.Vector3,
    currB: THREE.Vector3,
  ): void {
    const base = this.skidHead * 12

    this.skidPositions[base] = prevA.x
    this.skidPositions[base + 1] = prevA.y
    this.skidPositions[base + 2] = prevA.z

    this.skidPositions[base + 3] = prevB.x
    this.skidPositions[base + 4] = prevB.y
    this.skidPositions[base + 5] = prevB.z

    this.skidPositions[base + 6] = currB.x
    this.skidPositions[base + 7] = currB.y
    this.skidPositions[base + 8] = currB.z

    this.skidPositions[base + 9] = currA.x
    this.skidPositions[base + 10] = currA.y
    this.skidPositions[base + 11] = currA.z

    this.skidHead = (this.skidHead + 1) % MAX_SKID_SEGMENTS
    this.skidPosAttr.needsUpdate = true
  }

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: string,
    life: number,
    baseScale: number,
  ): void {
    const idx = this.puffHead
    this.puffHead = (this.puffHead + 1) % MAX_PUFFS

    const p = this.puffs[idx]
    p.active = true
    p.x = x
    p.y = y
    p.z = z
    p.vx = vx
    p.vy = vy
    p.vz = vz
    p.age = 0
    p.life = life
    p.baseScale = baseScale

    this.tmpColor.set(colorHex)
    this.puffMesh.setColorAt(idx, this.tmpColor)
    if (this.puffMesh.instanceColor) {
      this.puffMesh.instanceColor.needsUpdate = true
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose()
    }
  }
}
