import * as THREE from 'three'
import type {
  CurbSide,
  SurfaceType,
  TrackDefinition,
  TrackQueryResult,
  TrackRatioRange,
  TrackSample,
} from '../types/game'

const WORLD_UP = new THREE.Vector3(0, 1, 0)
const OVERHANG_FORGIVENESS = 0.65
const JUMP_RAMP_LENGTH = 24
const OPEN_RAMP_WALL_LENGTH = 15

function findMatchingRange(
  ratio: number,
  ranges: ReadonlyArray<TrackRatioRange>,
): TrackRatioRange | null {
  for (let i = 0; i < ranges.length; i++) {
    if (ratio >= ranges[i].startRatio && ratio <= ranges[i].endRatio) {
      return ranges[i]
    }
  }
  return null
}

function inRanges(ratio: number, ranges: ReadonlyArray<TrackRatioRange>): boolean {
  return findMatchingRange(ratio, ranges) !== null
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function resolveSurfaceAtRatio(
  ratio: number,
  definition: TrackDefinition,
): SurfaceType {
  if (definition.surfaceOverrides) {
    for (let i = 0; i < definition.surfaceOverrides.length; i++) {
      const ov = definition.surfaceOverrides[i]
      if (ratio >= ov.startRatio && ratio <= ov.endRatio) {
        return ov.surface
      }
    }
  }
  return definition.primarySurface
}

export class TrackSpline {
  public readonly definition: TrackDefinition
  public readonly samples: TrackSample[]
  public readonly totalLength: number
  public readonly checkpointSampleIndices: number[]

  private readonly queryTangent = new THREE.Vector3()
  private readonly queryRight = new THREE.Vector3()
  private readonly queryClosest = new THREE.Vector3()
  private readonly queryScratch = {
    sampleIndex: 0,
    sectionId: 0,
    surface: 'LIMESTONE' as SurfaceType,
    roadY: 0,
    signedLateralOffset: 0,
    progress: 0,
    width: 18,
    isOnBoostPad: false,
    isOnJumpRamp: false,
    isOverWaterGap: false,
    hasLeftRail: false,
    hasRightRail: false,
    isBeyondTrackEnds: false,
    tangent: null as unknown as THREE.Vector3,
    right: null as unknown as THREE.Vector3,
    closestPoint: null as unknown as THREE.Vector3,
    distSq: 0,
  }

  constructor(definition: TrackDefinition) {
    this.definition = definition

    const rawSections =
      definition.sections.length > 0
        ? definition.sections
        : [{ controlPoints: definition.controlPoints, sampleCount: definition.sampleCount }]

    const tempSamples: Array<{
      sectionId: number
      position: THREE.Vector3
      tangent: THREE.Vector3
      right: THREE.Vector3
      width: number
      distance: number
      innerCurbSide: CurbSide
      distToSectionEnd: number
      endsWithJumpRamp: boolean
    }> = []

    let cumulativeDist = 0

    for (let secIdx = 0; secIdx < rawSections.length; secIdx++) {
      const sec = rawSections[secIdx]
      const vectors = sec.controlPoints.map((cp) => new THREE.Vector3(cp.x, cp.y, cp.z))
      const curve = new THREE.CatmullRomCurve3(vectors, false, 'centripetal', 0.5)
      const count = sec.sampleCount
      const spacedPoints = curve.getSpacedPoints(count - 1)
      const cpWidths = sec.controlPoints.map((cp) => cp.width ?? definition.defaultWidth)

      const secDistances: number[] = new Array(count)
      secDistances[0] = 0
      for (let i = 1; i < count; i++) {
        secDistances[i] = secDistances[i - 1] + spacedPoints[i].distanceTo(spacedPoints[i - 1])
      }
      const secTotal = secDistances[count - 1]

      const tangents: THREE.Vector3[] = new Array(count)
      for (let i = 0; i < count; i++) {
        const prev = spacedPoints[Math.max(0, i - 1)]
        const next = spacedPoints[Math.min(count - 1, i + 1)]
        tangents[i] = new THREE.Vector3().subVectors(next, prev).normalize()
      }

      for (let i = 0; i < count; i++) {
        const secProgress = secTotal > 0 ? secDistances[i] / secTotal : 0
        const tangent = tangents[i]
        const right = new THREE.Vector3().crossVectors(tangent, WORLD_UP).normalize()
        const width = this.sampleWidth(secProgress, cpWidths)

        const prevT = tangents[Math.max(0, i - 4)]
        const nextT = tangents[Math.min(count - 1, i + 4)]
        const turnCrossY = prevT.z * nextT.x - prevT.x * nextT.z
        let innerCurbSide: CurbSide = 'none'
        if (turnCrossY > 0.045) {
          innerCurbSide = 'left'
        } else if (turnCrossY < -0.045) {
          innerCurbSide = 'right'
        }

        tempSamples.push({
          sectionId: secIdx,
          position: spacedPoints[i],
          tangent,
          right,
          width,
          distance: cumulativeDist + secDistances[i],
          innerCurbSide,
          distToSectionEnd: secTotal - secDistances[i],
          endsWithJumpRamp: Boolean(sec.endsWithJumpRamp),
        })
      }

      cumulativeDist += secTotal
    }

    this.totalLength = cumulativeDist
    this.samples = tempSamples.map((ts, idx) => {
      const progress = this.totalLength > 0 ? ts.distance / this.totalLength : 0
      const isJumpRamp = ts.endsWithJumpRamp && ts.distToSectionEnd <= JUMP_RAMP_LENGTH
      const isOpenRampEdge = ts.endsWithJumpRamp && ts.distToSectionEnd <= OPEN_RAMP_WALL_LENGTH
      const noOuter = inRanges(progress, definition.noOuterRailRanges)
      const hasLeftWall = !isOpenRampEdge && !(noOuter && ts.innerCurbSide !== 'left')
      const hasRightWall = !isOpenRampEdge && !(noOuter && ts.innerCurbSide !== 'right')
      const surface = resolveSurfaceAtRatio(progress, definition)
      const boostMatch = findMatchingRange(progress, definition.boostPads)

      return {
        index: idx,
        sectionId: ts.sectionId,
        surface,
        position: ts.position,
        tangent: ts.tangent,
        right: ts.right,
        width: ts.width,
        distance: ts.distance,
        progress,
        hasLeftWall,
        hasRightWall,
        innerCurbSide: ts.innerCurbSide,
        isBoostPad: boostMatch !== null,
        boostPadLateralRatio: boostMatch?.lateralRatio ?? 0,
        boostPadWidthRatio: boostMatch?.widthRatio ?? 0.34,
        isJumpRamp,
      }
    })

    this.checkpointSampleIndices = definition.checkpointRatios.map((ratio) => {
      let bestIdx = 0
      let bestDiff = Number.POSITIVE_INFINITY
      for (let i = 0; i < this.samples.length; i++) {
        const d = Math.abs(this.samples[i].progress - ratio)
        if (d < bestDiff) {
          bestDiff = d
          bestIdx = i
        }
      }
      return bestIdx
    })
  }

  private sampleWidth(progress: number, cpWidths: number[]): number {
    if (cpWidths.length <= 1) {
      return cpWidths[0] ?? this.definition.defaultWidth
    }
    const scaled = Math.max(0, Math.min(1, progress)) * (cpWidths.length - 1)
    const idx = Math.floor(scaled)
    const nextIdx = Math.min(cpWidths.length - 1, idx + 1)
    const frac = smoothstep(scaled - idx)
    return cpWidths[idx] + (cpWidths[nextIdx] - cpWidths[idx]) * frac
  }

  public getSpawnSample(): TrackSample {
    return this.samples[Math.min(4, this.samples.length - 1)]
  }

  public getCheckpointSample(checkpointIndex: number): TrackSample {
    const clamped = Math.max(
      0,
      Math.min(this.checkpointSampleIndices.length - 1, checkpointIndex),
    )
    const sampleIdx = this.checkpointSampleIndices[clamped]
    return this.samples[sampleIdx]
  }

  public getSampleByProgress(ratio: number): TrackSample {
    const target = Math.max(0, Math.min(1, ratio))
    let bestIdx = 0
    let bestDiff = Number.POSITIVE_INFINITY
    for (let i = 0; i < this.samples.length; i++) {
      const d = Math.abs(this.samples[i].progress - target)
      if (d < bestDiff) {
        bestDiff = d
        bestIdx = i
      }
    }
    return this.samples[bestIdx]
  }

  public sampleAtDistance(
    targetDist: number,
    outPos: THREE.Vector3,
    outTan: THREE.Vector3,
    outRight: THREE.Vector3,
  ): {
    width: number
    progress: number
    surface: SurfaceType
    innerCurbSide: CurbSide
    isBoostPad: boolean
    boostPadLateralRatio: number
    isJumpRamp: boolean
    sampleIndex: number
  } {
    const clamped = Math.max(0, Math.min(this.totalLength, targetDist))
    let lo = 0
    let hi = this.samples.length - 1
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1
      if (this.samples[mid].distance <= clamped) lo = mid
      else hi = mid
    }
    const a = this.samples[lo]
    const b = this.samples[Math.min(this.samples.length - 1, lo + 1)]
    const span = b.distance - a.distance
    const sameSec = a.sectionId === b.sectionId
    const t = sameSec && span > 1e-4 ? (clamped - a.distance) / span : 0

    if (sameSec) {
      outPos.lerpVectors(a.position, b.position, t)
      outTan.lerpVectors(a.tangent, b.tangent, t).normalize()
      outRight.lerpVectors(a.right, b.right, t).normalize()
    } else {
      // Ballistic-friendly arc across disconnected jump gaps
      const gapT = span > 1e-4 ? Math.max(0, Math.min(1, (clamped - a.distance) / span)) : 0
      outPos.lerpVectors(a.position, b.position, gapT)
      outPos.y += Math.sin(gapT * Math.PI) * 3.1
      outTan.lerpVectors(a.tangent, b.tangent, gapT).normalize()
      outRight.lerpVectors(a.right, b.right, gapT).normalize()
    }

    const active = t > 0.5 ? b : a
    return {
      width: a.width + (b.width - a.width) * t,
      progress: this.totalLength > 0 ? clamped / this.totalLength : 0,
      surface: active.surface,
      innerCurbSide: active.innerCurbSide,
      isBoostPad: active.isBoostPad,
      boostPadLateralRatio: active.boostPadLateralRatio,
      isJumpRamp: active.isJumpRamp,
      sampleIndex: t > 0.5 ? lo + 1 : lo,
    }
  }

  public queryTrack(x: number, z: number, hintIndex = -1): TrackQueryResult {
    const lastSeg = this.samples.length - 2
    let startIdx = 0
    let endIdx = lastSeg

    if (hintIndex >= 0 && hintIndex <= lastSeg) {
      startIdx = Math.max(0, hintIndex - 38)
      endIdx = Math.min(lastSeg, hintIndex + 38)
    }

    let best = this.findBestSegment(x, z, startIdx, endIdx)

    const maxLocalDist = best.width * 0.5 + 14
    if (hintIndex >= 0 && best.distSq > maxLocalDist * maxLocalDist) {
      best = this.findBestSegment(x, z, 0, lastSeg)
    }

    return {
      sampleIndex: best.sampleIndex,
      sectionId: best.sectionId,
      surface: best.surface,
      roadY: best.roadY,
      signedLateralOffset: best.signedLateralOffset,
      progress: best.progress,
      width: best.width,
      isOnBoostPad: best.isOnBoostPad,
      isOnJumpRamp: best.isOnJumpRamp,
      isOverWaterGap: best.isOverWaterGap,
      hasLeftRail: best.hasLeftRail,
      hasRightRail: best.hasRightRail,
      isBeyondTrackEnds: best.isBeyondTrackEnds,
      tangent: best.tangent,
      right: best.right,
      closestPoint: best.closestPoint,
    }
  }

  public static isWithinOverhang(signedLateralOffset: number, width: number): boolean {
    return Math.abs(signedLateralOffset) <= width * 0.5 + OVERHANG_FORGIVENESS
  }

  private findBestSegment(
    x: number,
    z: number,
    startIdx: number,
    endIdx: number,
  ): TrackQueryResult & { distSq: number } {
    let bestIdx = -1
    let bestSegT = 0
    let bestDistSq = Number.POSITIVE_INFINITY
    let bestClosestX = 0
    let bestClosestZ = 0

    for (let i = startIdx; i <= endIdx; i++) {
      const s0 = this.samples[i]
      const s1 = this.samples[i + 1]
      if (s0.sectionId !== s1.sectionId) continue

      const a = s0.position
      const b = s1.position
      const dx = b.x - a.x
      const dz = b.z - a.z
      const segLenSq = dx * dx + dz * dz
      let segT = 0
      if (segLenSq > 1e-6) {
        segT = ((x - a.x) * dx + (z - a.z) * dz) / segLenSq
        if (segT < 0) segT = 0
        else if (segT > 1) segT = 1
      }
      const cx = a.x + dx * segT
      const cz = a.z + dz * segT
      const ox = x - cx
      const oz = z - cz
      const distSq = ox * ox + oz * oz

      if (distSq < bestDistSq) {
        bestDistSq = distSq
        bestIdx = i
        bestSegT = segT
        bestClosestX = cx
        bestClosestZ = cz
      }
    }

    if (bestIdx < 0) {
      return this.findBestSegment(x, z, 0, this.samples.length - 2)
    }

    const s0 = this.samples[bestIdx]
    const s1 = this.samples[bestIdx + 1]
    const roadY = s0.position.y + (s1.position.y - s0.position.y) * bestSegT
    const width = s0.width + (s1.width - s0.width) * bestSegT
    const distance = s0.distance + (s1.distance - s0.distance) * bestSegT
    const progress = this.totalLength > 0 ? distance / this.totalLength : 0

    const tangent = this.queryTangent
      .copy(s0.tangent)
      .lerp(s1.tangent, bestSegT)
      .normalize()
    const right = this.queryRight.crossVectors(tangent, WORLD_UP).normalize()

    const signedLateralOffset =
      (x - bestClosestX) * right.x + (z - bestClosestZ) * right.z

    const activeSample = bestSegT > 0.5 ? s1 : s0
    const padCenter = activeSample.boostPadLateralRatio * width * 0.5
    const padHalfW = width * activeSample.boostPadWidthRatio
    const isOnBoostPad =
      activeSample.isBoostPad && Math.abs(signedLateralOffset - padCenter) <= padHalfW
    const isOnJumpRamp = activeSample.isJumpRamp

    let isOverWaterGap = false
    let isBeyondTrackEnds = false

    const isSectionStart =
      bestIdx === 0 || this.samples[bestIdx - 1].sectionId !== s0.sectionId
    const isSectionEnd =
      bestIdx + 1 === this.samples.length - 1 ||
      this.samples[bestIdx + 2].sectionId !== s1.sectionId

    if (isSectionEnd && bestSegT >= 1 - 1e-4) {
      const forwardPast =
        (x - s1.position.x) * s1.tangent.x + (z - s1.position.z) * s1.tangent.z
      if (forwardPast > 0.45) {
        if (bestIdx + 1 < this.samples.length - 1) {
          isOverWaterGap = true
        } else {
          isBeyondTrackEnds = true
        }
      }
    } else if (isSectionStart && bestSegT <= 1e-4) {
      const backwardPast =
        (x - s0.position.x) * s0.tangent.x + (z - s0.position.z) * s0.tangent.z
      if (backwardPast < -0.45) {
        if (bestIdx > 0) {
          isOverWaterGap = true
        } else {
          isBeyondTrackEnds = true
        }
      }
    }

    const r = this.queryScratch
    r.sampleIndex = bestSegT > 0.5 ? bestIdx + 1 : bestIdx
    r.sectionId = s0.sectionId
    r.surface = activeSample.surface
    r.roadY = roadY
    r.signedLateralOffset = signedLateralOffset
    r.progress = progress
    r.width = width
    r.isOnBoostPad = isOnBoostPad
    r.isOnJumpRamp = isOnJumpRamp
    r.isOverWaterGap = isOverWaterGap
    r.hasLeftRail = activeSample.hasLeftWall
    r.hasRightRail = activeSample.hasRightWall
    r.isBeyondTrackEnds = isBeyondTrackEnds
    r.tangent = tangent
    r.right = right
    r.closestPoint = this.queryClosest.set(bestClosestX, roadY, bestClosestZ)
    r.distSq = bestDistSq
    return r
  }
}
