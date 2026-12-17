import * as THREE from 'three'
import { getSurfaceProfile } from '../config/surfaces'
import type { TrackDefinition, TrackEnvironment, TrackSample } from '../types/game'
import type { TrackSpline } from './TrackSpline'

export interface BuiltTrackWorld {
  group: THREE.Group
  update: (elapsedTime: number) => void
  dispose: () => void
}

function createCheckeredBannerTexture(label: string, accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const cols = 16
    const rows = 4
    const cellW = canvas.width / cols
    const cellH = canvas.height / rows

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#1E293B' : '#F8FAFC'
        ctx.fillRect(c * cellW, r * cellH, cellW + 0.5, cellH + 0.5)
      }
    }

    ctx.fillStyle = '#1E293B'
    ctx.fillRect(96, 20, 320, 88)
    ctx.strokeStyle = accentColor
    ctx.lineWidth = 6
    ctx.strokeRect(99, 23, 314, 82)

    ctx.fillStyle = '#FFFFFF'
    ctx.font = '900 50px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 256, 66)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function createBoostChevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.fillStyle = '#1E293B'
    ctx.fillRect(0, 0, 256, 256)

    // Crisp sunlit tangerine border strips
    ctx.fillStyle = '#F97316'
    ctx.fillRect(0, 0, 18, 256)
    ctx.fillRect(238, 0, 18, 256)

    // Alternating bright white & warm tangerine chevrons
    for (let i = 0; i < 3; i++) {
      const cy = 48 + i * 76
      ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F97316'
      ctx.beginPath()
      ctx.moveTo(128, cy - 28)
      ctx.lineTo(218, cy + 20)
      ctx.lineTo(218, cy + 44)
      ctx.lineTo(128, cy - 4)
      ctx.lineTo(38, cy + 44)
      ctx.lineTo(38, cy + 20)
      ctx.closePath()
      ctx.fill()
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

function createJumpRampTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.fillStyle = '#1F2937'
    ctx.fillRect(0, 0, 256, 256)

    ctx.fillStyle = '#F97316'
    ctx.fillRect(0, 0, 20, 256)
    ctx.fillRect(236, 0, 20, 256)

    for (let i = 0; i < 3; i++) {
      const cy = 44 + i * 76
      ctx.fillStyle = i === 0 ? '#FBBF24' : '#F97316'
      ctx.beginPath()
      ctx.moveTo(128, cy - 30)
      ctx.lineTo(222, cy + 16)
      ctx.lineTo(222, cy + 46)
      ctx.lineTo(128, cy)
      ctx.lineTo(34, cy + 46)
      ctx.lineTo(34, cy + 16)
      ctx.closePath()
      ctx.fill()
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

function createTurnChevronTexture(direction: 'left' | 'right'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.fillStyle = '#E05A3A'
    ctx.fillRect(0, 0, 256, 128)
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = 10
    ctx.strokeRect(5, 5, 246, 118)

    ctx.fillStyle = '#FFFFFF'
    const dir = direction === 'right' ? 1 : -1
    for (let i = 0; i < 3; i++) {
      const cx = 62 + i * 66
      ctx.beginPath()
      ctx.moveTo(cx - dir * 24, 24)
      ctx.lineTo(cx + dir * 2, 24)
      ctx.lineTo(cx + dir * 26, 64)
      ctx.lineTo(cx + dir * 2, 104)
      ctx.lineTo(cx - dir * 24, 104)
      ctx.lineTo(cx, 64)
      ctx.closePath()
      ctx.fill()
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function pushQuad(
  positions: number[],
  normals: number[],
  colors: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  normal: THREE.Vector3,
  color: THREE.Color,
): void {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
  positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)

  for (let i = 0; i < 6; i++) {
    normals.push(normal.x, normal.y, normal.z)
    colors.push(color.r, color.g, color.b)
  }
}

function pushQuadAutoNormal(
  positions: number[],
  normals: number[],
  colors: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  color: THREE.Color,
): void {
  const ab = new THREE.Vector3().subVectors(b, a)
  const ac = new THREE.Vector3().subVectors(c, a)
  const normal = new THREE.Vector3().crossVectors(ab, ac).normalize()
  pushQuad(positions, normals, colors, a, b, c, d, normal, color)
}

function buildGeometry(
  positions: number[],
  normals: number[],
  colors: number[],
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.computeBoundingSphere()
  return geo
}

export class TrackBuilder {
  public static build(spline: TrackSpline): BuiltTrackWorld {
    const group = new THREE.Group()
    const disposables: Array<{ dispose: () => void }> = []

    const def = spline.definition
    const samples = spline.samples
    const trackCenter = TrackBuilder.computeCentroid(samples)

    // 1. Bright Daylight Sky Dome
    const sky = TrackBuilder.buildSkyDome(trackCenter, def)
    group.add(sky.mesh)
    disposables.push(sky.geo, sky.mat)

    // 2. Ocean / Canyon Gorge / Alpine Valley Floor Plane
    const ground = TrackBuilder.buildGroundPlane(trackCenter, def)
    group.add(ground.mesh)
    disposables.push(ground.geo, ground.mat)

    // 3. Per-Segment Surface Road Deck + Smooth Cushioned Retaining Walls
    const roadMeshes = TrackBuilder.buildRoadAndDeck(samples, def)
    for (const item of roadMeshes) {
      group.add(item.mesh)
      disposables.push(item.geo, item.mat)
    }

    // 4. Inner Apex Curbs
    const curbs = TrackBuilder.buildInnerCurbs(samples)
    group.add(curbs.mesh)
    disposables.push(curbs.geo, curbs.mat)

    // 5. Viaduct Piers, Arches, and Waterline Foam Rings (water tracks only)
    const viaduct = TrackBuilder.buildViaductStructure(samples, def)
    for (const item of viaduct) {
      group.add(item.mesh)
      disposables.push(item.geo, item.mat)
    }

    // 6. Glowing Amber Boost Pads
    const boostPads = TrackBuilder.buildBoostPads(samples)
    group.add(boostPads.group)
    disposables.push(...boostPads.disposables)

    // 7. Bold Orange-and-Black Chevron Jump Ramps
    const jumpRamps = TrackBuilder.buildJumpRamps(samples)
    group.add(jumpRamps.group)
    disposables.push(...jumpRamps.disposables)

    // 8. Start & Finish Checkered Gantries
    const startIdx = Math.min(9, samples.length - 1)
    const finishIdx = Math.max(0, samples.length - 12)
    const startGantry = TrackBuilder.buildGantry(samples[startIdx], 'START', '#F97316')
    const finishGantry = TrackBuilder.buildGantry(samples[finishIdx], 'FINISH', '#10B981')
    group.add(startGantry.group, finishGantry.group)
    disposables.push(...startGantry.disposables, ...finishGantry.disposables)

    // 9. Directional Corner Chevron Signs
    const chevrons = TrackBuilder.buildCornerChevrons(samples)
    group.add(chevrons.group)
    disposables.push(...chevrons.disposables)

    // 10. Grounded Environment Scenery + Roadside Biome Setpieces
    const scenery = TrackBuilder.buildEnvironmentScenery(samples, trackCenter, def.environment)
    group.add(scenery.group)
    disposables.push(...scenery.disposables)

    const biomeProps = TrackBuilder.buildRoadsideBiomeLandmarks(samples)
    group.add(biomeProps.group)
    disposables.push(...biomeProps.disposables)

    return {
      group,
      update: (elapsedTime: number) => {
        ground.update(elapsedTime)
        boostPads.update(elapsedTime)
      },
      dispose: () => {
        for (const d of disposables) {
          d.dispose()
        }
      },
    }
  }

  private static computeCentroid(samples: TrackSample[]): THREE.Vector3 {
    const center = new THREE.Vector3()
    for (let i = 0; i < samples.length; i++) {
      center.add(samples[i].position)
    }
    center.divideScalar(Math.max(1, samples.length))
    return center
  }

  private static buildSkyDome(center: THREE.Vector3, def: TrackDefinition) {
    const geo = new THREE.SphereGeometry(1700, 24, 16)
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(def.skyTop) },
        uHorizonColor: { value: new THREE.Color(def.skyHorizon) },
        uBottomColor: { value: new THREE.Color(def.fogColor) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos - vec3(${center.x.toFixed(1)}, 0.0, ${center.z.toFixed(1)})).y;
          vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.0, 0.55, max(h, 0.0)));
          col = mix(col, uBottomColor, smoothstep(0.0, -0.25, min(h, 0.0)));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(center.x, 0, center.z)
    return { mesh, geo, mat }
  }

  private static buildGroundPlane(center: THREE.Vector3, def: TrackDefinition) {
    const size = 2800
    const segs = 76
    const geo = new THREE.PlaneGeometry(size, size, segs, segs)
    geo.rotateX(-Math.PI / 2)

    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute
    const count = posAttr.count
    const baseXZ = new Float32Array(count * 2)
    const colors = new Float32Array(count * 3)
    const c1 = new THREE.Color(def.groundColorA)
    const c2 = new THREE.Color(def.groundColorB)
    const snowCol = new THREE.Color('#DCEFF6')
    const tmp = new THREE.Color()

    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i)
      const z = posAttr.getZ(i)
      const worldZ = z + center.z
      baseXZ[i * 2] = x
      baseXZ[i * 2 + 1] = z

      const n = 0.5 + 0.5 * Math.sin(x * 0.045) * Math.cos(z * 0.045)
      tmp.copy(c1).lerp(c2, n)

      if (def.environment === 'MIXED' && worldZ < -450 && worldZ > -830) {
        const snowBlend = Math.min(1, Math.min((-450 - worldZ) / 140, (worldZ + 830) / 140))
        tmp.lerp(snowCol, Math.max(0, snowBlend))
      }

      if (!def.isWaterGround) {
        // Gentle low-poly valley/canyon floor undulations
        const hill =
          Math.sin(x * 0.028) * Math.cos(z * 0.028) * 1.1 +
          Math.sin((x + z) * 0.05) * 0.45
        posAttr.setY(i, hill)
      }

      colors[i * 3] = tmp.r
      colors[i * 3 + 1] = tmp.g
      colors[i * 3 + 2] = tmp.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: def.isWaterGround ? 0.36 : 0.9,
      metalness: def.isWaterGround ? 0.04 : 0.01,
      flatShading: true,
    })

    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(center.x, 0, center.z)
    mesh.receiveShadow = true

    let lastWaveUpdate = -1
    const update = (elapsedTime: number) => {
      if (!def.isWaterGround) return
      if (lastWaveUpdate >= 0 && elapsedTime - lastWaveUpdate < 0.032) {
        return
      }
      lastWaveUpdate = elapsedTime

      for (let i = 0; i < count; i++) {
        const x = baseXZ[i * 2]
        const z = baseXZ[i * 2 + 1]
        const wave =
          Math.sin(x * 0.065 + elapsedTime * 1.45) * 0.16 +
          Math.cos(z * 0.075 - elapsedTime * 1.15) * 0.14
        posAttr.setY(i, wave)
      }
      posAttr.needsUpdate = true
      geo.computeVertexNormals()
    }

    return { mesh, geo, mat, update }
  }

  private static buildRoadAndDeck(samples: TrackSample[], def: TrackDefinition) {
    const stripeColor = new THREE.Color('#FFFFFF')
    const roadPos: number[] = []
    const roadNorm: number[] = []
    const roadCol: number[] = []

    const deckPos: number[] = []
    const deckNorm: number[] = []
    const deckCol: number[] = []

    const stripePos: number[] = []
    const stripeNorm: number[] = []
    const stripeCol: number[] = []

    const up = new THREE.Vector3(0, 1, 0)
    const deckDepth = 2.4
    const wallHeight = 1.1
    const wallThickness = 0.9

    const addSectionEndCap = (s: TrackSample, faceForward: boolean) => {
      const surf = getSurfaceProfile(s.surface)
      const capColor = new THREE.Color(surf.wallColor)
      const hw = s.width * 0.5
      const l = s.position.clone().addScaledVector(s.right, -hw)
      const r = s.position.clone().addScaledVector(s.right, hw)
      const lb = l.clone().setY(l.y - deckDepth)
      const rb = r.clone().setY(r.y - deckDepth)
      if (faceForward) {
        pushQuadAutoNormal(deckPos, deckNorm, deckCol, r, rb, lb, l, capColor)
      } else {
        pushQuadAutoNormal(deckPos, deckNorm, deckCol, l, lb, rb, r, capColor)
      }
    }

    addSectionEndCap(samples[0], false)

    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i]
      const s1 = samples[i + 1]

      if (s0.sectionId !== s1.sectionId) {
        addSectionEndCap(s0, true)
        addSectionEndCap(s1, false)
        continue
      }

      const surf = getSurfaceProfile(s0.surface)
      const roadColor = new THREE.Color(surf.roadColor)
      const shoulderColor = new THREE.Color(surf.shoulderColor)
      const wallColor = new THREE.Color(surf.wallColor)
      const wallShadeColor = wallColor.clone().multiplyScalar(0.92)
      const curbBevelColor = wallColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.45)

      const hw0 = s0.width * 0.5
      const hw1 = s1.width * 0.5

      const l0 = s0.position.clone().addScaledVector(s0.right, -hw0)
      const r0 = s0.position.clone().addScaledVector(s0.right, hw0)
      const l1 = s1.position.clone().addScaledVector(s1.right, -hw1)
      const r1 = s1.position.clone().addScaledVector(s1.right, hw1)

      const segColor = i % 2 === 0 ? roadColor : roadColor.clone().lerp(shoulderColor, 0.35)
      pushQuad(roadPos, roadNorm, roadCol, l0, r0, r1, l1, up, segColor)

      if (
        Math.floor(i / 3) % 2 === 0 &&
        !s0.isBoostPad &&
        !s0.isJumpRamp &&
        s0.surface !== 'DIRT'
      ) {
        const sw = 0.24
        const sl0 = s0.position.clone().addScaledVector(s0.right, -sw)
        const sr0 = s0.position.clone().addScaledVector(s0.right, sw)
        const sl1 = s1.position.clone().addScaledVector(s1.right, -sw)
        const sr1 = s1.position.clone().addScaledVector(s1.right, sw)
        sl0.y += 0.025
        sr0.y += 0.025
        sl1.y += 0.025
        sr1.y += 0.025
        pushQuad(stripePos, stripeNorm, stripeCol, sl0, sr0, sr1, sl1, up, stripeColor)
      }

      const lb0 = l0.clone().setY(l0.y - deckDepth)
      const rb0 = r0.clone().setY(r0.y - deckDepth)
      const lb1 = l1.clone().setY(l1.y - deckDepth)
      const rb1 = r1.clone().setY(r1.y - deckDepth)

      pushQuadAutoNormal(deckPos, deckNorm, deckCol, l0, l1, lb1, lb0, wallColor)
      pushQuadAutoNormal(deckPos, deckNorm, deckCol, r0, rb0, rb1, r1, wallColor)
      pushQuad(
        deckPos,
        deckNorm,
        deckCol,
        lb0,
        lb1,
        rb1,
        rb0,
        new THREE.Vector3(0, -1, 0),
        wallShadeColor,
      )

      if (s0.hasLeftWall && s1.hasLeftWall) {
        TrackBuilder.pushCurbWallSegment(
          deckPos,
          deckNorm,
          deckCol,
          l0,
          l1,
          s0.right.clone().negate(),
          s1.right.clone().negate(),
          wallThickness,
          wallHeight,
          true,
          curbBevelColor,
          wallColor,
        )
      }
      if (s0.hasRightWall && s1.hasRightWall) {
        TrackBuilder.pushCurbWallSegment(
          deckPos,
          deckNorm,
          deckCol,
          r0,
          r1,
          s0.right,
          s1.right,
          wallThickness,
          wallHeight,
          false,
          curbBevelColor,
          wallColor,
        )
      }
    }

    addSectionEndCap(samples[samples.length - 1], true)

    const roadGeo = buildGeometry(roadPos, roadNorm, roadCol)
    const roadMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: def.primarySurface === 'ICE' ? 0.32 : 0.82,
      metalness: def.primarySurface === 'ICE' ? 0.14 : 0.02,
      flatShading: true,
    })
    const roadMesh = new THREE.Mesh(roadGeo, roadMat)
    roadMesh.receiveShadow = true

    const deckGeo = buildGeometry(deckPos, deckNorm, deckCol)
    const deckMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    })
    const deckMesh = new THREE.Mesh(deckGeo, deckMat)
    deckMesh.castShadow = true
    deckMesh.receiveShadow = true

    const stripeGeo = buildGeometry(stripePos, stripeNorm, stripeCol)
    const stripeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.75,
      metalness: 0.0,
    })
    const stripeMesh = new THREE.Mesh(stripeGeo, stripeMat)
    stripeMesh.receiveShadow = true

    return [
      { mesh: roadMesh, geo: roadGeo, mat: roadMat },
      { mesh: deckMesh, geo: deckGeo, mat: deckMat },
      { mesh: stripeMesh, geo: stripeGeo, mat: stripeMat },
    ]
  }

  private static pushCurbWallSegment(
    pos: number[],
    norm: number[],
    col: number[],
    in0: THREE.Vector3,
    in1: THREE.Vector3,
    outDir0: THREE.Vector3,
    outDir1: THREE.Vector3,
    thickness: number,
    height: number,
    isLeft: boolean,
    topColor: THREE.Color,
    sideColor: THREE.Color,
  ): void {
    const innerH = height * 0.78
    const bevelInset = thickness * 0.28

    const it0 = in0.clone().setY(in0.y + innerH)
    const it1 = in1.clone().setY(in1.y + innerH)

    const bt0 = in0.clone().addScaledVector(outDir0, bevelInset).setY(in0.y + height)
    const bt1 = in1.clone().addScaledVector(outDir1, bevelInset).setY(in1.y + height)

    const ob0 = in0.clone().addScaledVector(outDir0, thickness)
    const ob1 = in1.clone().addScaledVector(outDir1, thickness)
    const ot0 = ob0.clone().setY(ob0.y + height * 0.92)
    const ot1 = ob1.clone().setY(ob1.y + height * 0.92)

    if (isLeft) {
      pushQuadAutoNormal(pos, norm, col, in0, in1, it1, it0, topColor)
      pushQuadAutoNormal(pos, norm, col, it0, it1, bt1, bt0, topColor)
      pushQuadAutoNormal(pos, norm, col, bt0, bt1, ot1, ot0, topColor)
      pushQuadAutoNormal(pos, norm, col, ob0, ot0, ot1, ob1, sideColor)
    } else {
      pushQuadAutoNormal(pos, norm, col, in0, it0, it1, in1, topColor)
      pushQuadAutoNormal(pos, norm, col, it0, bt0, bt1, it1, topColor)
      pushQuadAutoNormal(pos, norm, col, bt0, ot0, ot1, bt1, topColor)
      pushQuadAutoNormal(pos, norm, col, ob0, ob1, ot1, ot0, sideColor)
    }
  }

  private static buildInnerCurbs(samples: TrackSample[]) {
    const pos: number[] = []
    const norm: number[] = []
    const col: number[] = []

    const curbWidth = 0.85
    const curbHeight = 0.14
    const up = new THREE.Vector3(0, 1, 0)

    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i]
      const s1 = samples[i + 1]
      if (s0.sectionId !== s1.sectionId) continue
      if (s0.innerCurbSide === 'none' || s0.isJumpRamp) continue

      const surf = getSurfaceProfile(s0.surface)
      const blockColor = new THREE.Color(
        i % 2 === 0 ? surf.curbPrimaryColor : surf.curbSecondaryColor,
      )

      const sign = s0.innerCurbSide === 'left' ? -1 : 1
      const hw0 = s0.width * 0.5
      const hw1 = s1.width * 0.5

      const edge0 = s0.position.clone().addScaledVector(s0.right, sign * hw0)
      const edge1 = s1.position.clone().addScaledVector(s1.right, sign * hw1)

      const inner0 = s0.position.clone().addScaledVector(s0.right, sign * (hw0 - curbWidth))
      const inner1 = s1.position.clone().addScaledVector(s1.right, sign * (hw1 - curbWidth))

      const topEdge0 = edge0.clone().setY(edge0.y + curbHeight)
      const topEdge1 = edge1.clone().setY(edge1.y + curbHeight)
      const topInner0 = inner0.clone().setY(inner0.y + 0.025)
      const topInner1 = inner1.clone().setY(inner1.y + 0.025)

      if (sign < 0) {
        pushQuad(pos, norm, col, topEdge0, topInner0, topInner1, topEdge1, up, blockColor)
        pushQuadAutoNormal(pos, norm, col, edge0, edge1, topEdge1, topEdge0, blockColor)
      } else {
        pushQuad(pos, norm, col, topInner0, topEdge0, topEdge1, topInner1, up, blockColor)
        pushQuadAutoNormal(pos, norm, col, edge0, topEdge0, topEdge1, edge1, blockColor)
      }
    }

    const geo = buildGeometry(pos, norm, col)
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.02,
      flatShading: true,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    mesh.castShadow = true
    return { mesh, geo, mat }
  }

  private static buildViaductStructure(samples: TrackSample[], def: TrackDefinition) {
    const pierStride = 12
    const pierIndices: number[] = []
    let lastSection = -1
    let lastPierIdx = -99

    for (let i = 3; i < samples.length - 3; i++) {
      const s = samples[i]
      const isSectionStart = s.sectionId !== lastSection
      const isSectionEnd =
        i + 1 < samples.length && samples[i + 1].sectionId !== s.sectionId
      lastSection = s.sectionId

      if (isSectionStart || isSectionEnd || i - lastPierIdx >= pierStride) {
        pierIndices.push(i)
        lastPierIdx = i
      }
    }

    const pierPos: number[] = []
    const pierNorm: number[] = []
    const pierCol: number[] = []

    const pierGeo = new THREE.BoxGeometry(1, 1, 1)
    const pierMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.9,
      metalness: 0.02,
      flatShading: true,
    })
    const pierMesh = new THREE.InstancedMesh(pierGeo, pierMat, pierIndices.length)
    pierMesh.castShadow = true
    pierMesh.receiveShadow = true

    const collarGeo = new THREE.BoxGeometry(1, 1, 1)
    const collarMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.9,
      flatShading: true,
    })
    const collarMesh = new THREE.InstancedMesh(collarGeo, collarMat, pierIndices.length)
    collarMesh.receiveShadow = true

    const foamGeo = new THREE.RingGeometry(2.4, 3.3, 12)
    foamGeo.rotateX(-Math.PI / 2)
    const foamMat = new THREE.MeshBasicMaterial({
      color: '#E0F7FA',
      transparent: true,
      opacity: def.isWaterGround ? 0.75 : 0.0,
      visible: def.isWaterGround,
    })
    const foamMesh = new THREE.InstancedMesh(foamGeo, foamMat, pierIndices.length)

    const dummy = new THREE.Object3D()
    for (let k = 0; k < pierIndices.length; k++) {
      const s = samples[pierIndices[k]]
      const surf = getSurfaceProfile(s.surface)
      const pierColor = new THREE.Color(surf.wallColor)
      const topY = s.position.y - 2.3
      const bottomY = -4.0
      const height = topY - bottomY
      const yaw = Math.atan2(s.tangent.x, s.tangent.z)
      const pierWidth = Math.max(5.5, s.width - 3.6)

      dummy.position.set(s.position.x, bottomY + height * 0.5, s.position.z)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.set(pierWidth, height, 2.5)
      dummy.updateMatrix()
      pierMesh.setMatrixAt(k, dummy.matrix)
      pierMesh.setColorAt(k, pierColor)

      dummy.position.set(s.position.x, 0.35, s.position.z)
      dummy.scale.set(pierWidth + 1.0, 1.4, 3.1)
      dummy.updateMatrix()
      collarMesh.setMatrixAt(k, dummy.matrix)
      collarMesh.setColorAt(k, pierColor)

      dummy.position.set(s.position.x, 0.12, s.position.z)
      dummy.scale.set(pierWidth * 0.24, 1, 1.4)
      dummy.updateMatrix()
      foamMesh.setMatrixAt(k, dummy.matrix)
    }
    if (pierMesh.instanceColor) pierMesh.instanceColor.needsUpdate = true
    if (collarMesh.instanceColor) collarMesh.instanceColor.needsUpdate = true

    // Arched spandrel walls matching each segment's terrain wall palette
    const archSegments = 8
    const up = new THREE.Vector3(0, 1, 0)

    for (let k = 0; k < pierIndices.length - 1; k++) {
      const i0 = pierIndices[k]
      const i1 = pierIndices[k + 1]
      const sA = samples[i0]
      const sB = samples[i1]
      if (sA.sectionId !== sB.sectionId) continue

      const surf = getSurfaceProfile(sA.surface)
      const archColSide = new THREE.Color(surf.wallColor).lerp(new THREE.Color('#FFFFFF'), 0.2)
      const archColSoffit = new THREE.Color(surf.wallColor).multiplyScalar(0.85)
      const archHalfWidth = Math.min(sA.width, sB.width) * 0.5 - 1.5
      const archDrop = 6.2

      for (let a = 0; a < archSegments; a++) {
        const t0 = a / archSegments
        const t1 = (a + 1) / archSegments
        const archShape0 = Math.sin(t0 * Math.PI)
        const archShape1 = Math.sin(t1 * Math.PI)

        const idx0 = Math.round(i0 + (i1 - i0) * t0)
        const idx1 = Math.round(i0 + (i1 - i0) * t1)
        const p0 = samples[idx0]
        const p1 = samples[idx1]

        const deckBottom0 = p0.position.y - 2.3
        const deckBottom1 = p1.position.y - 2.3

        const archY0 = deckBottom0 - archDrop * (1 - archShape0 * 0.86)
        const archY1 = deckBottom1 - archDrop * (1 - archShape1 * 0.86)

        const lt0 = p0.position.clone().addScaledVector(p0.right, -archHalfWidth).setY(deckBottom0)
        const lt1 = p1.position.clone().addScaledVector(p1.right, -archHalfWidth).setY(deckBottom1)
        const lb0 = lt0.clone().setY(archY0)
        const lb1 = lt1.clone().setY(archY1)
        pushQuadAutoNormal(pierPos, pierNorm, pierCol, lt0, lt1, lb1, lb0, archColSide)

        const rt0 = p0.position.clone().addScaledVector(p0.right, archHalfWidth).setY(deckBottom0)
        const rt1 = p1.position.clone().addScaledVector(p1.right, archHalfWidth).setY(deckBottom1)
        const rb0 = rt0.clone().setY(archY0)
        const rb1 = rt1.clone().setY(archY1)
        pushQuadAutoNormal(pierPos, pierNorm, pierCol, rt0, rb0, rb1, rt1, archColSide)

        pushQuad(pierPos, pierNorm, pierCol, lb0, lb1, rb1, rb0, up.clone().negate(), archColSoffit)
      }
    }

    const archGeo = buildGeometry(pierPos, pierNorm, pierCol)
    const archMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    })
    const archMesh = new THREE.Mesh(archGeo, archMat)
    archMesh.castShadow = true
    archMesh.receiveShadow = true

    return [
      { mesh: pierMesh, geo: pierGeo, mat: pierMat },
      { mesh: collarMesh, geo: collarGeo, mat: collarMat },
      { mesh: foamMesh, geo: foamGeo, mat: foamMat },
      { mesh: archMesh, geo: archGeo, mat: archMat },
    ]
  }

  private static buildBoostPads(samples: TrackSample[]) {
    const group = new THREE.Group()
    const disposables: Array<{ dispose: () => void }> = []
    const tex = createBoostChevronTexture()
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#F59E0B'),
      emissiveMap: tex,
      emissiveIntensity: 0.75,
      roughness: 0.35,
      metalness: 0.1,
    })
    disposables.push(tex, mat)

    let i = 0
    while (i < samples.length) {
      if (!samples[i].isBoostPad) {
        i++
        continue
      }
      const startIdx = i
      const sec = samples[i].sectionId
      while (i + 1 < samples.length && samples[i + 1].isBoostPad && samples[i + 1].sectionId === sec) {
        i++
      }
      const endIdx = i
      if (endIdx > startIdx) {
        const sMid = samples[Math.floor((startIdx + endIdx) * 0.5)]
        const mesh = TrackBuilder.buildOverlayStrip(
          samples,
          startIdx,
          endIdx,
          sMid.boostPadWidthRatio,
          0.045,
          2.0,
          mat,
          sMid.boostPadLateralRatio,
        )
        group.add(mesh.mesh)
        disposables.push(mesh.geo)
      }
      i++
    }

    const update = (elapsedTime: number) => {
      tex.offset.y = -(elapsedTime * 1.6) % 1
      mat.emissiveIntensity = 0.65 + 0.28 * Math.sin(elapsedTime * 5.2)
    }

    return { group, disposables, update }
  }

  private static buildJumpRamps(samples: TrackSample[]) {
    const group = new THREE.Group()
    const disposables: Array<{ dispose: () => void }> = []
    const tex = createJumpRampTexture()
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#F97316'),
      emissiveMap: tex,
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.05,
    })
    disposables.push(tex, mat)

    let i = 0
    while (i < samples.length) {
      if (!samples[i].isJumpRamp) {
        i++
        continue
      }
      const startIdx = i
      const sec = samples[i].sectionId
      while (i + 1 < samples.length && samples[i + 1].isJumpRamp && samples[i + 1].sectionId === sec) {
        i++
      }
      const endIdx = i
      if (endIdx > startIdx) {
        const strip = TrackBuilder.buildOverlayStrip(samples, startIdx, endIdx, 0.45, 0.05, 1.5, mat)
        group.add(strip.mesh)
        disposables.push(strip.geo)
      }
      i++
    }

    return { group, disposables }
  }

  private static buildOverlayStrip(
    samples: TrackSample[],
    startIdx: number,
    endIdx: number,
    widthRatio: number,
    yOffset: number,
    uvRepeats: number,
    mat: THREE.Material,
    lateralRatio = 0,
  ) {
    const pos: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    const span = endIdx - startIdx

    for (let i = startIdx; i <= endIdx; i++) {
      const s = samples[i]
      const centerOff = lateralRatio * (s.width * 0.5)
      const hw = s.width * widthRatio
      const l = s.position.clone().addScaledVector(s.right, centerOff - hw)
      const r = s.position.clone().addScaledVector(s.right, centerOff + hw)
      l.y += yOffset
      r.y += yOffset

      const vCoord = ((i - startIdx) / span) * uvRepeats
      pos.push(l.x, l.y, l.z, r.x, r.y, r.z)
      uvs.push(0, vCoord, 1, vCoord)
    }

    for (let i = 0; i < span; i++) {
      const a = i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      indices.push(a, b, d, a, d, c)
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()

    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    return { mesh, geo }
  }

  private static buildGantry(sample: TrackSample, label: string, accentColor: string) {
    const group = new THREE.Group()
    const disposables: Array<{ dispose: () => void }> = []

    const yaw = Math.atan2(sample.tangent.x, sample.tangent.z)
    group.position.copy(sample.position)
    group.rotation.y = yaw

    const span = sample.width + 1.6
    const height = 7.2

    const postGeo = new THREE.BoxGeometry(0.8, height, 0.8)
    const postMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.6,
      metalness: 0.2,
      flatShading: true,
    })

    const leftPost = new THREE.Mesh(postGeo, postMat)
    leftPost.position.set(-span * 0.5, height * 0.5 - 0.3, 0)
    leftPost.castShadow = true

    const rightPost = new THREE.Mesh(postGeo, postMat)
    rightPost.position.set(span * 0.5, height * 0.5 - 0.3, 0)
    rightPost.castShadow = true

    const barGeo = new THREE.BoxGeometry(span + 1.2, 2.2, 0.6)
    const bannerTex = createCheckeredBannerTexture(label, accentColor)
    const barSideMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.65,
    })
    const barFaceMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.4,
    })

    const crossbar = new THREE.Mesh(barGeo, [
      barSideMat,
      barSideMat,
      barSideMat,
      barSideMat,
      barFaceMat,
      barFaceMat,
    ])
    crossbar.position.set(0, height - 0.6, 0)
    crossbar.castShadow = true

    group.add(leftPost, rightPost, crossbar)
    disposables.push(postGeo, postMat, barGeo, bannerTex, barSideMat, barFaceMat)

    return { group, disposables }
  }

  private static buildCornerChevrons(samples: TrackSample[]) {
    const group = new THREE.Group()
    const disposables: Array<{ dispose: () => void }> = []

    const leftTex = createTurnChevronTexture('left')
    const rightTex = createTurnChevronTexture('right')
    const backMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.75,
      flatShading: true,
    })
    const leftFaceMat = new THREE.MeshStandardMaterial({
      map: leftTex,
      emissive: new THREE.Color('#E05A3A'),
      emissiveMap: leftTex,
      emissiveIntensity: 0.25,
      roughness: 0.45,
    })
    const rightFaceMat = new THREE.MeshStandardMaterial({
      map: rightTex,
      emissive: new THREE.Color('#E05A3A'),
      emissiveMap: rightTex,
      emissiveIntensity: 0.25,
      roughness: 0.45,
    })
    const postMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.7,
    })

    const boardGeo = new THREE.BoxGeometry(2.6, 1.35, 0.16)
    const postGeo = new THREE.BoxGeometry(0.14, 1.6, 0.14)
    disposables.push(
      leftTex,
      rightTex,
      backMat,
      leftFaceMat,
      rightFaceMat,
      postMat,
      boardGeo,
      postGeo,
    )

    const leftMaterials = [backMat, backMat, backMat, backMat, leftFaceMat, backMat]
    const rightMaterials = [backMat, backMat, backMat, backMat, rightFaceMat, backMat]

    let lastPlacedIdx = -99
    for (let i = 10; i < samples.length - 12; i++) {
      const s = samples[i]
      if (s.innerCurbSide === 'none' || s.isJumpRamp) continue
      if (i - lastPlacedIdx < 10) continue

      const isLeftTurn = s.innerCurbSide === 'left'
      const outerSign = isLeftTurn ? 1 : -1

      const signGroup = new THREE.Group()
      const pos = s.position
        .clone()
        .addScaledVector(s.right, outerSign * (s.width * 0.5 + 0.9))
      signGroup.position.set(pos.x, pos.y + 1.25, pos.z)

      const faceYaw = Math.atan2(-s.tangent.x, -s.tangent.z) - outerSign * 0.18
      signGroup.rotation.y = faceYaw

      const board = new THREE.Mesh(
        boardGeo,
        isLeftTurn ? leftMaterials : rightMaterials,
      )
      board.position.set(0, 0.65, 0)
      board.castShadow = true

      const leftPost = new THREE.Mesh(postGeo, postMat)
      leftPost.position.set(-0.85, -0.25, 0)
      const rightPost = new THREE.Mesh(postGeo, postMat)
      rightPost.position.set(0.85, -0.25, 0)

      signGroup.add(board, leftPost, rightPost)
      group.add(signGroup)
      lastPlacedIdx = i
    }

    return { group, disposables }
  }

  private static buildEnvironmentScenery(
    samples: TrackSample[],
    center: THREE.Vector3,
    env: TrackEnvironment,
  ) {
    const group = new THREE.Group()
    const disposables: Array<{ dispose: () => void }> = []

    const rockGeo = new THREE.DodecahedronGeometry(1, 0)
    const mesaGeo = new THREE.CylinderGeometry(0.65, 1.0, 1.0, 7)
    const pineGeo = new THREE.ConeGeometry(1, 2.2, 6)
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.28, 1.0, 6)

    const coastalRockMat = new THREE.MeshStandardMaterial({
      color: '#D8C7A6',
      roughness: 0.92,
      flatShading: true,
    })
    const coastalRockAltMat = new THREE.MeshStandardMaterial({
      color: '#C9B691',
      roughness: 0.94,
      flatShading: true,
    })
    const hillsideMat = new THREE.MeshStandardMaterial({
      color: '#5DAE6E',
      roughness: 0.86,
      flatShading: true,
    })
    const canyonMesaMat = new THREE.MeshStandardMaterial({
      color: '#C26D3D',
      roughness: 0.92,
      flatShading: true,
    })
    const canyonCapMat = new THREE.MeshStandardMaterial({
      color: '#D98A54',
      roughness: 0.9,
      flatShading: true,
    })
    const alpineRockMat = new THREE.MeshStandardMaterial({
      color: '#94A3B8',
      roughness: 0.88,
      flatShading: true,
    })
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.72,
      flatShading: true,
    })
    const pineMat = new THREE.MeshStandardMaterial({
      color: '#2D6A4F',
      roughness: 0.86,
      flatShading: true,
    })
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#78350F',
      roughness: 0.9,
      flatShading: true,
    })

    disposables.push(
      rockGeo,
      mesaGeo,
      pineGeo,
      trunkGeo,
      coastalRockMat,
      coastalRockAltMat,
      hillsideMat,
      canyonMesaMat,
      canyonCapMat,
      alpineRockMat,
      snowCapMat,
      pineMat,
      trunkMat,
    )

    // Scatter scenic formations flanking the South -> North route cleanly outside track bounds
    const candidates: Array<{ x: number; z: number; r: number; h: number }> = []
    for (let z = 65; z >= -1140; z -= 115) {
      const sideOffset = ((Math.abs(z) / 115) % 2) * 30
      candidates.push({ x: center.x - 165 - sideOffset, z, r: 52 + ((Math.abs(z) * 7) % 22), h: 34 + ((Math.abs(z) * 5) % 18) })
      candidates.push({ x: center.x + 165 + sideOffset, z: z - 45, r: 50 + ((Math.abs(z) * 11) % 24), h: 32 + ((Math.abs(z) * 3) % 20) })
    }
    // Far horizon backdrop peaks
    candidates.push(
      { x: center.x + 360, z: center.z - 220, r: 115, h: 72 },
      { x: center.x - 360, z: center.z - 260, r: 120, h: 76 },
      { x: center.x, z: center.z - 620, r: 145, h: 86 },
    )

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i]
      let safe = true
      for (let s = 0; s < samples.length; s += 3) {
        const sp = samples[s].position
        const dx = sp.x - c.x
        const dz = sp.z - c.z
        const minClear = c.r + samples[s].width * 0.5 + 24
        if (dx * dx + dz * dz < minClear * minClear) {
          safe = false
          break
        }
      }
      if (!safe) continue

      // Determine biome for this cluster (MIXED matches Limestone -> Asphalt -> Ice -> Dirt -> Limestone)
      let clusterEnv = env
      if (env === 'MIXED') {
        if (c.z > -220) clusterEnv = 'COASTAL'
        else if (c.z > -450) clusterEnv = 'HARBOR'
        else if (c.z > -810) clusterEnv = 'GLACIER'
        else if (c.z > -980) clusterEnv = 'CANYON'
        else clusterEnv = 'COASTAL'
      }

      const item = new THREE.Group()
      item.position.set(c.x, 0, c.z)
      item.rotation.y = i * 0.85

      if (clusterEnv === 'CANYON') {
        // Terracotta flat-topped sandstone mesas
        const baseMesa = new THREE.Mesh(mesaGeo, canyonMesaMat)
        baseMesa.position.set(0, c.h * 0.36 - 1.5, 0)
        baseMesa.scale.set(c.r * 0.82, c.h * 0.72, c.r * 0.72)
        baseMesa.receiveShadow = true
        item.add(baseMesa)

        const topMesa = new THREE.Mesh(mesaGeo, canyonCapMat)
        topMesa.position.set(c.r * 0.14, c.h * 0.62 - 1.5, -c.r * 0.08)
        topMesa.scale.set(c.r * 0.48, c.h * 0.42, c.r * 0.44)
        topMesa.receiveShadow = true
        item.add(topMesa)
      } else if (clusterEnv === 'GLACIER') {
        // Snow-capped alpine mountain peak + dark-green pine tree clusters
        const mountain = new THREE.Mesh(rockGeo, alpineRockMat)
        mountain.position.set(0, c.h * 0.25 - 2.0, 0)
        mountain.scale.set(c.r * 0.84, c.h * 0.72, c.r * 0.74)
        mountain.receiveShadow = true
        item.add(mountain)

        const snowSlope = new THREE.Mesh(rockGeo, snowCapMat)
        snowSlope.position.set(-c.r * 0.08, c.h * 0.48 - 1.5, c.r * 0.06)
        snowSlope.scale.set(c.r * 0.56, c.h * 0.45, c.r * 0.52)
        snowSlope.receiveShadow = true
        item.add(snowSlope)

        // Add low-poly alpine pine clusters around the base shoulder
        if (c.r < 95) {
          for (let p = 0; p < 3; p++) {
            const px = (p - 1) * (c.r * 0.34)
            const pz = (p % 2 === 0 ? 1 : -1) * (c.r * 0.42)
            const trunk = new THREE.Mesh(trunkGeo, trunkMat)
            trunk.position.set(px, 1.6, pz)
            trunk.scale.set(1.3, 3.2, 1.3)
            const crown = new THREE.Mesh(pineGeo, pineMat)
            crown.position.set(px, 5.2, pz)
            crown.scale.set(2.4, 3.4, 2.4)
            item.add(trunk, crown)
          }
        }
      } else {
        // Grounded coastal rock islands (COASTAL & HARBOR)
        const mainRock = new THREE.Mesh(rockGeo, coastalRockMat)
        mainRock.position.set(0, c.h * 0.16 - 2.0, 0)
        mainRock.scale.set(c.r * 0.86, c.h * 0.56, c.r * 0.74)
        mainRock.rotation.set(0.08, 0.4, -0.06)
        mainRock.receiveShadow = true
        item.add(mainRock)

        const shoulderRock = new THREE.Mesh(rockGeo, coastalRockAltMat)
        shoulderRock.position.set(c.r * 0.26, c.h * 0.28 - 2.0, -c.r * 0.12)
        shoulderRock.scale.set(c.r * 0.52, c.h * 0.62, c.r * 0.48)
        shoulderRock.rotation.set(-0.1, 1.1, 0.12)
        shoulderRock.receiveShadow = true
        item.add(shoulderRock)

        if (c.r > 22) {
          const greenMound = new THREE.Mesh(rockGeo, hillsideMat)
          greenMound.position.set(-c.r * 0.14, c.h * 0.44 - 2.0, c.r * 0.1)
          greenMound.scale.set(c.r * 0.58, c.h * 0.3, c.r * 0.5)
          greenMound.rotation.set(0.05, 0.7, -0.04)
          greenMound.receiveShadow = true
          item.add(greenMound)
        }
      }

      group.add(item)
    }

    return { group, disposables }
  }

  private static buildRoadsideBiomeLandmarks(samples: TrackSample[]) {
    const group = new THREE.Group()
    const disposables: Array<{ dispose: () => void }> = []

    const woodMat = new THREE.MeshStandardMaterial({
      color: '#854D0E',
      roughness: 0.9,
      flatShading: true,
    })
    const overhangMat = new THREE.MeshStandardMaterial({
      color: '#C26D3D',
      roughness: 0.9,
      flatShading: true,
    })
    const containerTealMat = new THREE.MeshStandardMaterial({
      color: '#0EA5B7',
      roughness: 0.55,
      flatShading: true,
    })
    const containerOrangeMat = new THREE.MeshStandardMaterial({
      color: '#F97316',
      roughness: 0.55,
      flatShading: true,
    })
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.5,
      metalness: 0.35,
      flatShading: true,
    })
    const snowBankMat = new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      roughness: 0.72,
      flatShading: true,
    })
    const boxGeo = new THREE.BoxGeometry(1, 1, 1)
    const bankGeo = new THREE.DodecahedronGeometry(1, 0)
    disposables.push(
      woodMat,
      overhangMat,
      containerTealMat,
      containerOrangeMat,
      steelMat,
      snowBankMat,
      boxGeo,
      bankGeo,
    )

    let lastPlaced = -18
    for (let i = 16; i < samples.length - 16; i++) {
      const s = samples[i]
      if (s.isJumpRamp || i - lastPlaced < 18) continue

      const yaw = Math.atan2(s.tangent.x, s.tangent.z)
      const side = (Math.floor(i / 18) % 2 === 0 ? 1 : -1) as 1 | -1
      const edgeDist = s.width * 0.5 + 1.8

      if (s.surface === 'DIRT') {
        lastPlaced = i
        // Wooden rally rail fence just outside curb
        const fence = new THREE.Group()
        const fencePos = s.position.clone().addScaledVector(s.right, side * (s.width * 0.5 + 1.25))
        fence.position.set(fencePos.x, fencePos.y + 0.65, fencePos.z)
        fence.rotation.y = yaw
        const rail = new THREE.Mesh(boxGeo, woodMat)
        rail.scale.set(0.18, 0.2, 6.2)
        rail.position.y = 0.45
        const postA = new THREE.Mesh(boxGeo, woodMat)
        postA.scale.set(0.24, 1.3, 0.24)
        postA.position.z = -2.4
        const postB = new THREE.Mesh(boxGeo, woodMat)
        postB.scale.set(0.24, 1.3, 0.24)
        postB.position.z = 2.4
        fence.add(rail, postA, postB)
        group.add(fence)

        // Occasional canyon rock overhang arch pillar safely outside road
        if (i % 3 === 0) {
          const rock = new THREE.Mesh(bankGeo, overhangMat)
          const rPos = s.position.clone().addScaledVector(s.right, -side * (s.width * 0.5 + 9.5))
          rock.position.set(rPos.x, rPos.y - 2.0, rPos.z)
          rock.scale.set(5.5, 9.5, 6.5)
          rock.rotation.set(0.1, yaw, -side * 0.22)
          group.add(rock)
        }
      } else if (s.surface === 'ASPHALT') {
        lastPlaced = i
        // Painted shipping containers cleanly outside harbor edge
        const container = new THREE.Mesh(
          boxGeo,
          i % 2 === 0 ? containerTealMat : containerOrangeMat,
        )
        const cPos = s.position.clone().addScaledVector(s.right, side * (edgeDist + 3.4))
        container.position.set(cPos.x, cPos.y + 0.8, cPos.z)
        container.scale.set(3.0, 2.8, 7.2)
        container.rotation.y = yaw
        container.castShadow = true
        group.add(container)

        // Overhead steel port gantry every second harbor landmark
        if (i % 2 === 0) {
          const gantry = new THREE.Group()
          gantry.position.copy(s.position)
          gantry.rotation.y = yaw
          const span = s.width + 2.8
          const leftCol = new THREE.Mesh(boxGeo, steelMat)
          leftCol.scale.set(0.75, 9.2, 0.75)
          leftCol.position.set(-span * 0.5, 4.2, 0)
          const rightCol = new THREE.Mesh(boxGeo, steelMat)
          rightCol.scale.set(0.75, 9.2, 0.75)
          rightCol.position.set(span * 0.5, 4.2, 0)
          const beam = new THREE.Mesh(boxGeo, steelMat)
          beam.scale.set(span + 1.2, 0.9, 1.1)
          beam.position.set(0, 8.8, 0)
          gantry.add(leftCol, rightCol, beam)
          group.add(gantry)
        }
      } else if (s.surface === 'ICE') {
        lastPlaced = i
        // Crisp roadside snowbank mounds flanking outer shoulder
        const bank = new THREE.Mesh(bankGeo, snowBankMat)
        const bPos = s.position.clone().addScaledVector(s.right, side * (s.width * 0.5 + 1.65))
        bank.position.set(bPos.x, bPos.y + 0.3, bPos.z)
        bank.scale.set(2.2, 1.1, 4.8)
        bank.rotation.y = yaw
        group.add(bank)
      }
    }

    return { group, disposables }
  }
}
