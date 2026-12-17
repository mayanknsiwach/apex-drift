import * as THREE from 'three'
import type { CarId, CarState, PaintId } from '../types/game'

export interface VehicleRig {
  root: THREE.Group
  chassisGroup: THREE.Group
  frontLeftPivot: THREE.Group
  frontRightPivot: THREE.Group
  wheelSpinMeshes: THREE.Group[]
  brakeLightMat: THREE.MeshStandardMaterial
  flameGroup: THREE.Group
  disposables: Array<{ dispose: () => void }>
}

export interface GhostVisualOptions {
  tintColor: string
  emissiveColor: string
  opacity: number
}

/**
 * Shared procedural low-poly 4-Vehicle Rig builder.
 * Reused by both the player CarMesh and translucent RacerGhostMesh / Phase 5 rivals.
 */
export function buildVehicleRig(
  carId: CarId,
  ghostOptions?: GhostVisualOptions,
  solidPaintColor?: string,
  paintId: PaintId = 'stock',
  proSpec = false,
): VehicleRig {
  const root = new THREE.Group()
  const chassisGroup = new THREE.Group()
  root.add(chassisGroup)

  const disposables: Array<{ dispose: () => void }> = []
  const wheelSpinMeshes: THREE.Group[] = []
  const isGhost = Boolean(ghostOptions)

  const makeMat = (
    color: string,
    roughness: number,
    metalness = 0.08,
    emissive?: string,
    emissiveIntensity = 0,
  ): THREE.MeshStandardMaterial => {
    const mat = isGhost && ghostOptions
      ? new THREE.MeshStandardMaterial({
          color: ghostOptions.tintColor,
          emissive: new THREE.Color(ghostOptions.emissiveColor),
          emissiveIntensity: 0.24,
          roughness: 0.35,
          metalness: 0.05,
          transparent: true,
          opacity: ghostOptions.opacity,
          depthWrite: false,
          flatShading: true,
        })
      : new THREE.MeshStandardMaterial({
          color,
          emissive: emissive ? new THREE.Color(emissive) : undefined,
          emissiveIntensity,
          roughness,
          metalness,
          flatShading: true,
        })
    disposables.push(mat)
    return mat
  }

  const darkTrimMat = isGhost && ghostOptions
    ? makeMat(ghostOptions.tintColor, 0.5)
    : makeMat('#1F2937', 0.78, 0.1)
  const glassMat = isGhost && ghostOptions
    ? makeMat(ghostOptions.tintColor, 0.25)
    : makeMat('#1E293B', 0.18, 0.35)
  const headlightMat = isGhost && ghostOptions
    ? makeMat(ghostOptions.tintColor, 0.25)
    : makeMat('#FEF9C3', 0.2, 0.0, '#FEF08A', 0.9)
  const brakeLightMat = isGhost && ghostOptions
    ? makeMat(ghostOptions.tintColor, 0.3)
    : makeMat('#EF4444', 0.3, 0.0, '#DC2626', 0.5)
  const metalMat = isGhost && ghostOptions
    ? makeMat(ghostOptions.tintColor, 0.35)
    : makeMat('#9CA3AF', 0.35, 0.65)
  const whiteMat = isGhost && ghostOptions
    ? makeMat(ghostOptions.tintColor, 0.45)
    : makeMat('#F8FAFC', 0.45, 0.05)
  const tireMat = isGhost && ghostOptions
    ? new THREE.MeshStandardMaterial({
        color: '#334155',
        transparent: true,
        opacity: ghostOptions.opacity * 0.85,
        depthWrite: false,
        roughness: 0.8,
        flatShading: true,
      })
    : makeMat('#1F2937', 0.88, 0.02)
  if (isGhost) disposables.push(tireMat)
  const rimMat = isGhost && ghostOptions
    ? makeMat(ghostOptions.tintColor, 0.4)
    : makeMat('#6B7280', 0.4, 0.5)

  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: '#F97316',
    transparent: true,
    opacity: 0.85,
  })
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: '#FDE047',
  })
  disposables.push(flameOuterMat, flameInnerMat)

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
  ): THREE.Mesh => {
    const geo = new THREE.BoxGeometry(w, h, d)
    disposables.push(geo)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = !isGhost && castShadow
    mesh.receiveShadow = !isGhost
    parent.add(mesh)
    return mesh
  }

  const activePaint: PaintId =
    !isGhost && !solidPaintColor ? paintId : 'stock'

  const makePaintMat = (
    defaultColor: string,
    roughness = 0.4,
    metalness = 0.1,
  ): THREE.MeshStandardMaterial => {
    if (activePaint === 'apex-gold') {
      return makeMat('#F59E0B', 0.22, 0.72, '#D97706', 0.14)
    }
    if (activePaint === 'sunset-metallic') {
      return makeMat('#EA580C', 0.24, 0.68, '#F43F5E', 0.12)
    }
    if (activePaint === 'glacier-chrome') {
      return makeMat('#E0F2FE', 0.16, 0.85, '#7DD3FC', 0.1)
    }
    return makeMat(solidPaintColor ?? defaultColor, roughness, metalness)
  }

  let wheelRadius = 0.44
  let wheelWidth = 0.34
  let wheelTrackX = 0.98
  let frontAxleZ = 1.34
  let rearAxleZ = -1.28
  let exhaustPos = new THREE.Vector3(0.56, 0.44, -2.24)

  if (carId === 'dune-hauler') {
    const bodyMat = makePaintMat('#F97316', 0.42, 0.08)
    const jerryCanMat = makeMat('#DC2626', 0.65, 0.02)

    addBox(chassisGroup, 1.96, 0.56, 4.35, 0, 0.78, 0.05, bodyMat)
    const hoodGeo = new THREE.BoxGeometry(1.88, 0.24, 1.38)
    disposables.push(hoodGeo)
    const hood = new THREE.Mesh(hoodGeo, bodyMat)
    hood.position.set(0, 1.12, 1.48)
    hood.rotation.x = 0.09
    hood.castShadow = !isGhost
    chassisGroup.add(hood)

    addBox(chassisGroup, 1.76, 0.68, 1.56, 0, 1.38, 0.22, bodyMat)
    const windGeo = new THREE.BoxGeometry(1.56, 0.54, 0.12)
    disposables.push(windGeo)
    const windshield = new THREE.Mesh(windGeo, glassMat)
    windshield.position.set(0, 1.38, 1.0)
    windshield.rotation.x = -0.34
    chassisGroup.add(windshield)
    addBox(chassisGroup, 1.8, 0.44, 1.12, 0, 1.4, 0.2, glassMat, false)

    addBox(chassisGroup, 1.58, 0.14, 1.42, 0, 0.96, -1.36, darkTrimMat, false)
    addBox(chassisGroup, 0.18, 0.36, 1.55, 0.88, 1.14, -1.34, bodyMat)
    addBox(chassisGroup, 0.18, 0.36, 1.55, -0.88, 1.14, -1.34, bodyMat)
    addBox(chassisGroup, 1.88, 0.36, 0.16, 0, 1.14, -2.06, bodyMat)
    addBox(chassisGroup, 0.62, 0.32, 0.46, 0.34, 1.16, -1.16, darkTrimMat)
    addBox(chassisGroup, 0.3, 0.38, 0.24, -0.4, 1.18, -1.16, jerryCanMat)

    addBox(chassisGroup, 0.1, 0.68, 0.1, 0.72, 1.45, -0.64, darkTrimMat)
    addBox(chassisGroup, 0.1, 0.68, 0.1, -0.72, 1.45, -0.64, darkTrimMat)
    addBox(chassisGroup, 1.52, 0.1, 0.1, 0, 1.78, -0.64, darkTrimMat)
    const strutGeo = new THREE.BoxGeometry(0.09, 0.09, 1.28)
    disposables.push(strutGeo)
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(strutGeo, darkTrimMat)
      strut.position.set(side * 0.72, 1.44, -1.18)
      strut.rotation.x = 0.56
      strut.castShadow = !isGhost
      chassisGroup.add(strut)
    }
    for (const lx of [-0.46, -0.16, 0.16, 0.46]) {
      addBox(chassisGroup, 0.18, 0.16, 0.14, lx, 1.9, -0.6, darkTrimMat)
      addBox(chassisGroup, 0.13, 0.11, 0.04, lx, 1.9, -0.52, headlightMat, false)
    }

    for (const sx of [-1, 1]) {
      addBox(chassisGroup, 0.18, 0.22, 0.98, sx * 1.01, 0.88, 1.34, darkTrimMat)
      addBox(chassisGroup, 0.18, 0.22, 0.98, sx * 1.01, 0.88, -1.28, darkTrimMat)
    }
    addBox(chassisGroup, 2.04, 0.26, 0.26, 0, 0.54, 2.24, darkTrimMat)
    addBox(chassisGroup, 1.24, 0.28, 0.12, 0, 0.82, 2.24, darkTrimMat)
    addBox(chassisGroup, 0.34, 0.2, 0.08, 0.68, 0.86, 2.24, headlightMat, false)
    addBox(chassisGroup, 0.34, 0.2, 0.08, -0.68, 0.86, 2.24, headlightMat, false)
    addBox(chassisGroup, 2.02, 0.24, 0.22, 0, 0.54, -2.18, darkTrimMat)
    addBox(chassisGroup, 0.24, 0.28, 0.08, 0.8, 0.92, -2.14, brakeLightMat, false)
    addBox(chassisGroup, 0.24, 0.28, 0.08, -0.8, 0.92, -2.14, brakeLightMat, false)
  } else if (carId === 'apex-hatch') {
    const coralMat = makePaintMat('#EF4444', 0.38, 0.1)

    wheelRadius = 0.42
    wheelWidth = 0.34
    wheelTrackX = 0.95
    frontAxleZ = 1.24
    rearAxleZ = -1.22
    exhaustPos = new THREE.Vector3(0.48, 0.42, -2.06)

    addBox(chassisGroup, 1.92, 0.54, 3.95, 0, 0.72, 0, coralMat)
    addBox(chassisGroup, 1.78, 0.62, 2.1, 0, 1.26, -0.25, coralMat)
    const hoodGeo = new THREE.BoxGeometry(1.82, 0.22, 1.24)
    disposables.push(hoodGeo)
    const hood = new THREE.Mesh(hoodGeo, coralMat)
    hood.position.set(0, 1.02, 1.3)
    hood.rotation.x = 0.11
    hood.castShadow = !isGhost
    chassisGroup.add(hood)

    addBox(chassisGroup, 0.18, 0.04, 3.85, -0.2, 1.02, 0, whiteMat, false)
    addBox(chassisGroup, 0.18, 0.04, 3.85, 0.2, 1.02, 0, whiteMat, false)
    addBox(chassisGroup, 0.18, 0.04, 2.02, -0.2, 1.59, -0.25, whiteMat, false)
    addBox(chassisGroup, 0.18, 0.04, 2.02, 0.2, 1.59, -0.25, whiteMat, false)

    addBox(chassisGroup, 0.48, 0.18, 0.62, 0, 1.66, 0.1, darkTrimMat)
    const windGeo = new THREE.BoxGeometry(1.56, 0.5, 0.12)
    disposables.push(windGeo)
    const wind = new THREE.Mesh(windGeo, glassMat)
    wind.position.set(0, 1.28, 0.78)
    wind.rotation.x = -0.36
    chassisGroup.add(wind)
    addBox(chassisGroup, 1.82, 0.4, 1.48, 0, 1.28, -0.22, glassMat, false)

    addBox(chassisGroup, 0.12, 0.32, 0.16, -0.58, 1.68, -1.65, darkTrimMat)
    addBox(chassisGroup, 0.12, 0.32, 0.16, 0.58, 1.68, -1.65, darkTrimMat)
    addBox(chassisGroup, 1.86, 0.1, 0.42, 0, 1.84, -1.72, darkTrimMat)

    for (const sx of [-1, 1]) {
      addBox(chassisGroup, 0.2, 0.24, 0.94, sx * 1.0, 0.82, frontAxleZ, darkTrimMat)
      addBox(chassisGroup, 0.2, 0.24, 0.94, sx * 1.0, 0.82, rearAxleZ, darkTrimMat)
    }
    addBox(chassisGroup, 1.98, 0.24, 0.22, 0, 0.5, 2.0, darkTrimMat)
    addBox(chassisGroup, 0.34, 0.18, 0.08, 0.66, 0.8, 1.98, headlightMat, false)
    addBox(chassisGroup, 0.34, 0.18, 0.08, -0.66, 0.8, 1.98, headlightMat, false)
    addBox(chassisGroup, 1.96, 0.22, 0.22, 0, 0.5, -1.96, darkTrimMat)
    addBox(chassisGroup, 0.32, 0.18, 0.08, 0.66, 0.84, -1.98, brakeLightMat, false)
    addBox(chassisGroup, 0.32, 0.18, 0.08, -0.66, 0.84, -1.98, brakeLightMat, false)
  } else if (carId === 'solstice-wedge') {
    const creamMat =
      activePaint === 'apex-gold'
        ? makeMat('#FBBF24', 0.2, 0.74, '#D97706', 0.15)
        : activePaint === 'sunset-metallic'
          ? makeMat('#FB7185', 0.22, 0.68, '#EA580C', 0.12)
          : activePaint === 'glacier-chrome'
            ? makeMat('#F0F9FF', 0.16, 0.86, '#BAE6FD', 0.1)
            : makePaintMat('#FAF5E8', 0.32, 0.14)
    const terraMat =
      activePaint === 'apex-gold'
        ? makeMat('#FEF3C7', 0.28, 0.55)
        : activePaint === 'sunset-metallic'
          ? makeMat('#F59E0B', 0.25, 0.58)
          : activePaint === 'glacier-chrome'
            ? makeMat('#0284C7', 0.28, 0.5)
            : makeMat(solidPaintColor ? '#F8FAFC' : '#E05A3A', 0.36, 0.12)

    wheelRadius = 0.42
    wheelWidth = 0.36
    wheelTrackX = 1.04
    frontAxleZ = 1.38
    rearAxleZ = -1.32
    exhaustPos = new THREE.Vector3(0, 0.42, -2.26)

    addBox(chassisGroup, 2.08, 0.42, 4.38, 0, 0.62, 0, creamMat)
    addBox(chassisGroup, 2.14, 0.14, 2.9, 0, 0.46, 0.1, terraMat)
    addBox(chassisGroup, 0.54, 0.08, 1.85, 0, 0.86, 1.2, terraMat)

    const wedgeGeo = new THREE.BoxGeometry(1.94, 0.24, 1.5)
    disposables.push(wedgeGeo)
    const wedge = new THREE.Mesh(wedgeGeo, creamMat)
    wedge.position.set(0, 0.78, 1.44)
    wedge.rotation.x = 0.17
    wedge.castShadow = !isGhost
    chassisGroup.add(wedge)

    addBox(chassisGroup, 1.56, 0.44, 1.65, 0, 1.06, 0.08, glassMat)
    addBox(chassisGroup, 1.48, 0.1, 1.15, 0, 1.29, -0.05, creamMat)
    addBox(chassisGroup, 1.52, 0.24, 1.35, 0, 0.92, -1.28, terraMat)
    for (const lz of [-0.95, -1.25, -1.55]) {
      addBox(chassisGroup, 1.1, 0.06, 0.14, 0, 1.06, lz, darkTrimMat)
    }

    addBox(chassisGroup, 0.1, 0.38, 0.16, -0.68, 1.04, -1.94, darkTrimMat)
    addBox(chassisGroup, 0.1, 0.38, 0.16, 0.68, 1.04, -1.94, darkTrimMat)
    addBox(chassisGroup, 2.12, 0.08, 0.44, 0, 1.24, -2.02, terraMat)

    addBox(chassisGroup, 0.38, 0.12, 0.08, 0.68, 0.68, 2.18, headlightMat, false)
    addBox(chassisGroup, 0.38, 0.12, 0.08, -0.68, 0.68, 2.18, headlightMat, false)
    addBox(chassisGroup, 1.68, 0.14, 0.08, 0, 0.74, -2.18, brakeLightMat, false)
  } else {
    const oliveMat = makePaintMat('#65A30D', 0.5, 0.06)

    wheelRadius = 0.52
    wheelWidth = 0.4
    wheelTrackX = 1.06
    frontAxleZ = 1.36
    rearAxleZ = -1.28
    exhaustPos = new THREE.Vector3(0.45, 0.55, -2.18)

    addBox(chassisGroup, 1.48, 0.44, 3.65, 0, 0.78, -0.05, oliveMat)
    const skidGeo = new THREE.BoxGeometry(1.18, 0.14, 0.95)
    disposables.push(skidGeo)
    const skid = new THREE.Mesh(skidGeo, metalMat)
    skid.position.set(0, 0.6, 1.72)
    skid.rotation.x = -0.38
    chassisGroup.add(skid)

    addBox(chassisGroup, 1.24, 0.36, 1.25, 0, 1.02, 0.1, darkTrimMat, false)
    for (const sx of [-0.66, 0.66]) {
      addBox(chassisGroup, 0.1, 0.76, 0.1, sx, 1.38, 0.55, darkTrimMat)
      addBox(chassisGroup, 0.1, 0.76, 0.1, sx, 1.38, -0.68, darkTrimMat)
      addBox(chassisGroup, 0.1, 0.1, 1.32, sx, 1.76, -0.06, darkTrimMat)
    }
    addBox(chassisGroup, 1.42, 0.1, 0.1, 0, 1.76, 0.55, darkTrimMat)
    addBox(chassisGroup, 1.42, 0.1, 0.1, 0, 1.76, -0.68, darkTrimMat)

    const rearCageGeo = new THREE.BoxGeometry(0.1, 0.1, 1.36)
    disposables.push(rearCageGeo)
    for (const sx of [-0.62, 0.62]) {
      const bar = new THREE.Mesh(rearCageGeo, darkTrimMat)
      bar.position.set(sx, 1.38, -1.25)
      bar.rotation.x = 0.56
      bar.castShadow = !isGhost
      chassisGroup.add(bar)
    }

    const spareGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 10)
    disposables.push(spareGeo)
    const spare = new THREE.Mesh(spareGeo, tireMat)
    spare.position.set(0, 1.88, -0.25)
    spare.castShadow = !isGhost
    chassisGroup.add(spare)

    for (const lx of [-0.36, 0, 0.36]) {
      addBox(chassisGroup, 0.18, 0.16, 0.14, lx, 1.84, 0.56, darkTrimMat)
      addBox(chassisGroup, 0.14, 0.12, 0.04, lx, 1.84, 0.64, headlightMat, false)
    }
    addBox(chassisGroup, 0.28, 0.18, 0.08, 0.48, 0.96, -1.88, brakeLightMat, false)
    addBox(chassisGroup, 0.28, 0.18, 0.08, -0.48, 0.96, -1.88, brakeLightMat, false)
  }

  const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.42, 8)
  pipeGeo.rotateX(Math.PI / 2)
  disposables.push(pipeGeo)
  const pipe = new THREE.Mesh(pipeGeo, metalMat)
  pipe.position.copy(exhaustPos)
  chassisGroup.add(pipe)

  // Day-7 APEX PRO SPEC Widebody Aero Kit + GT Wing + Gold Trim
  if (proSpec && !isGhost && !solidPaintColor) {
    const goldTrimMat = makeMat('#FBBF24', 0.24, 0.74, '#D97706', 0.14)
    const carbonMat = makeMat('#1E293B', 0.55, 0.2)

    // Widebody side skirts + gold pinstripe trim
    for (const sx of [-1, 1]) {
      addBox(chassisGroup, 0.16, 0.14, 2.75, sx * 1.07, 0.48, 0.05, carbonMat)
      addBox(chassisGroup, 0.05, 0.07, 2.65, sx * 1.14, 0.52, 0.05, goldTrimMat, false)
      // Flared fender overfenders
      addBox(chassisGroup, 0.22, 0.2, 1.04, sx * 1.08, 0.84, frontAxleZ, carbonMat)
      addBox(chassisGroup, 0.22, 0.2, 1.04, sx * 1.08, 0.84, rearAxleZ, carbonMat)
    }

    // Front aero chin splitter + gold edge
    addBox(chassisGroup, 2.18, 0.1, 0.44, 0, 0.44, frontAxleZ + 0.88, carbonMat)
    addBox(chassisGroup, 2.2, 0.05, 0.1, 0, 0.45, frontAxleZ + 1.08, goldTrimMat, false)

    // Twin-strut GT rear wing + gold endplates
    const wingY = carId === 'solstice-wedge' ? 1.44 : 1.72
    const wingZ = rearAxleZ - 0.8
    for (const sx of [-0.62, 0.62]) {
      addBox(chassisGroup, 0.09, 0.48, 0.16, sx, wingY - 0.24, wingZ + 0.06, carbonMat)
    }
    addBox(chassisGroup, 2.18, 0.09, 0.46, 0, wingY, wingZ, carbonMat)
    addBox(chassisGroup, 2.14, 0.04, 0.12, 0, wingY + 0.05, wingZ - 0.14, goldTrimMat, false)
    for (const sx of [-1.09, 1.09]) {
      addBox(chassisGroup, 0.06, 0.28, 0.5, sx, wingY, wingZ, goldTrimMat, false)
    }
  }

  const flameGroup = new THREE.Group()
  flameGroup.position.set(exhaustPos.x, exhaustPos.y, exhaustPos.z - 0.2)
  const outerConeGeo = new THREE.ConeGeometry(0.22, 1.25, 7)
  outerConeGeo.rotateX(-Math.PI / 2)
  outerConeGeo.translate(0, 0, -0.62)
  const innerConeGeo = new THREE.ConeGeometry(0.12, 0.82, 6)
  innerConeGeo.rotateX(-Math.PI / 2)
  innerConeGeo.translate(0, 0, -0.41)
  disposables.push(outerConeGeo, innerConeGeo)

  const outerFlame = new THREE.Mesh(outerConeGeo, flameOuterMat)
  const innerFlame = new THREE.Mesh(innerConeGeo, flameInnerMat)
  flameGroup.add(outerFlame, innerFlame)
  flameGroup.visible = false
  chassisGroup.add(flameGroup)

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 12)
  tireGeo.rotateZ(Math.PI / 2)
  const rimGeo = new THREE.CylinderGeometry(
    wheelRadius * 0.55,
    wheelRadius * 0.55,
    wheelWidth + 0.02,
    8,
  )
  rimGeo.rotateZ(Math.PI / 2)
  disposables.push(tireGeo, rimGeo)

  const createWheel = (x: number, y: number, z: number): THREE.Group => {
    const steerPivot = new THREE.Group()
    steerPivot.position.set(x, y, z)

    const spinGroup = new THREE.Group()
    const tire = new THREE.Mesh(tireGeo, tireMat)
    tire.castShadow = !isGhost
    const rim = new THREE.Mesh(rimGeo, rimMat)
    spinGroup.add(tire, rim)
    steerPivot.add(spinGroup)
    wheelSpinMeshes.push(spinGroup)
    root.add(steerPivot)
    return steerPivot
  }

  const frontLeftPivot = createWheel(wheelTrackX, wheelRadius, frontAxleZ)
  const frontRightPivot = createWheel(-wheelTrackX, wheelRadius, frontAxleZ)
  createWheel(wheelTrackX, wheelRadius, rearAxleZ)
  createWheel(-wheelTrackX, wheelRadius, rearAxleZ)

  return {
    root,
    chassisGroup,
    frontLeftPivot,
    frontRightPivot,
    wheelSpinMeshes,
    brakeLightMat,
    flameGroup,
    disposables,
  }
}

export class CarMesh {
  public readonly root: THREE.Group
  private rig: VehicleRig
  private currentCarId: CarId
  private currentPaintId: PaintId = 'stock'
  private currentProSpec = false
  private celebratePending = false
  private celebrateStartTime = -10

  constructor(
    initialCarId: CarId = 'dune-hauler',
    paintId: PaintId = 'stock',
    proSpec = false,
  ) {
    this.root = new THREE.Group()
    this.currentCarId = initialCarId
    this.currentPaintId = paintId
    this.currentProSpec = proSpec
    this.rig = buildVehicleRig(initialCarId, undefined, undefined, paintId, proSpec)
    this.root.add(this.rig.root)
  }

  public setCarModel(
    carId: CarId,
    paintId: PaintId = this.currentPaintId,
    proSpec = this.currentProSpec,
  ): void {
    if (
      this.currentCarId === carId &&
      this.currentPaintId === paintId &&
      this.currentProSpec === proSpec
    ) {
      return
    }
    this.clearModel()
    this.currentCarId = carId
    this.currentPaintId = paintId
    this.currentProSpec = proSpec
    this.rig = buildVehicleRig(carId, undefined, undefined, paintId, proSpec)
    this.root.add(this.rig.root)
  }

  public triggerCelebrateBounce(): void {
    this.celebratePending = true
  }

  private clearModel(): void {
    this.root.remove(this.rig.root)
    for (const d of this.rig.disposables) {
      d.dispose()
    }
  }

  public sync(state: CarState, elapsedTime: number): void {
    if (this.celebratePending) {
      this.celebratePending = false
      this.celebrateStartTime = elapsedTime
    }

    let celebrateY = 0
    let celebratePitch = 0
    const celebrateDt = elapsedTime - this.celebrateStartTime
    if (celebrateDt >= 0 && celebrateDt < 0.48) {
      const p = celebrateDt / 0.48
      celebrateY = Math.abs(Math.sin(p * Math.PI * 2)) * 0.34 * (1 - p)
      celebratePitch = Math.sin(p * Math.PI * 2) * 0.06 * (1 - p)
    }

    this.root.position.set(state.x, state.y, state.z)
    this.root.rotation.order = 'YXZ'
    this.root.rotation.y = state.yaw
    this.root.rotation.x = state.roadPitch + state.tumblePitch
    this.root.rotation.z = state.tumbleRoll

    this.rig.chassisGroup.position.y = state.landingBounceOffset + celebrateY
    this.rig.chassisGroup.rotation.z = state.bodyRoll
    this.rig.chassisGroup.rotation.x = state.bodyPitch + celebratePitch

    this.rig.frontLeftPivot.rotation.y = state.frontWheelSteer
    this.rig.frontRightPivot.rotation.y = state.frontWheelSteer
    for (let i = 0; i < this.rig.wheelSpinMeshes.length; i++) {
      this.rig.wheelSpinMeshes[i].rotation.x = state.wheelSpin
    }

    this.rig.brakeLightMat.emissiveIntensity = state.isBraking ? 2.4 : 0.45

    if (state.isBoosting) {
      this.rig.flameGroup.visible = true
      const flicker = 0.85 + 0.35 * Math.sin(elapsedTime * 55)
      this.rig.flameGroup.scale.set(
        0.95 + flicker * 0.1,
        0.95 + flicker * 0.1,
        flicker * 1.15,
      )
    } else {
      this.rig.flameGroup.visible = false
    }
  }

  public dispose(): void {
    this.clearModel()
  }
}
