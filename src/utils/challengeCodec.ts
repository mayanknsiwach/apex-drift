import { CARS } from '../config/cars'
import { TRACKS } from '../config/tracks'
import type { CarId, GhostFrame, GhostRecording } from '../types/game'
import { sanitizeRacerName } from './storage'

interface CompactChallengePayload {
  v: 1
  tr: string
  c: CarId
  n: string
  tt: number
  /** Flat array: [t0, x0, y0, z0, yaw0, roll0, p0, dt1, dx1, dy1, dz1, yaw1, roll1, dp1, ...] */
  d: number[]
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(str: string): Uint8Array {
  const padLen = (4 - (str.length % 4)) % 4
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

async function deflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null
  try {
    const cs = new CompressionStream('deflate-raw')
    const outPromise = new Response(cs.readable).arrayBuffer()
    const writer = cs.writable.getWriter()
    const copy = new Uint8Array(input.byteLength)
    copy.set(input)
    await writer.write(copy)
    await writer.close()
    const buf = await outPromise
    return new Uint8Array(buf)
  } catch {
    return null
  }
}

async function inflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null
  try {
    const ds = new DecompressionStream('deflate-raw')
    const outPromise = new Response(ds.readable).arrayBuffer()
    const writer = ds.writable.getWriter()
    const copy = new Uint8Array(input.byteLength)
    copy.set(input)
    await writer.write(copy)
    await writer.close()
    const buf = await outPromise
    return new Uint8Array(buf)
  } catch {
    return null
  }
}

function downsampleFrames(frames: GhostFrame[]): GhostFrame[] {
  if (frames.length <= 2) return frames
  const sampled: GhostFrame[] = [frames[0]]
  let lastT = frames[0][0]
  for (let i = 1; i < frames.length - 1; i++) {
    if (frames[i][0] - lastT >= 0.12) {
      sampled.push(frames[i])
      lastT = frames[i][0]
    }
  }
  sampled.push(frames[frames.length - 1])
  return sampled
}

export async function encodeChallenge(recording: GhostRecording): Promise<string> {
  const frames = downsampleFrames(recording.frames)
  const d: number[] = []

  let prevT = 0
  let prevX = 0
  let prevY = 0
  let prevZ = 0
  let prevP = 0

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]
    const qt = Math.round(f[0] * 100)
    const qx = Math.round(f[1] * 10)
    const qy = Math.round(f[2] * 10)
    const qz = Math.round(f[3] * 10)
    const qYaw = Math.round(f[4] * 100)
    const qRoll = Math.round(f[5] * 100)
    const qProg = Math.round(f[6] * 1000)

    if (i === 0) {
      d.push(qt, qx, qy, qz, qYaw, qRoll, qProg)
    } else {
      d.push(
        qt - prevT,
        qx - prevX,
        qy - prevY,
        qz - prevZ,
        qYaw,
        qRoll,
        qProg - prevP,
      )
    }

    prevT = qt
    prevX = qx
    prevY = qy
    prevZ = qz
    prevP = qProg
  }

  const payload: CompactChallengePayload = {
    v: 1,
    tr: recording.trackId,
    c: recording.carId,
    n: sanitizeRacerName(recording.racerName),
    tt: Math.round(recording.totalTime * 100),
    d,
  }

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload))
  const compressed = await deflateRaw(jsonBytes)
  if (compressed) {
    return `z${toBase64Url(compressed)}`
  }
  return `r${toBase64Url(jsonBytes)}`
}

export async function decodeChallenge(encoded: string): Promise<GhostRecording | null> {
  try {
    const trimmed = encoded.trim()
    if (trimmed.length < 4) return null

    const mode = trimmed[0]
    const body = trimmed.slice(1)
    let jsonBytes: Uint8Array | null = null

    if (mode === 'z') {
      jsonBytes = await inflateRaw(fromBase64Url(body))
    } else if (mode === 'r') {
      jsonBytes = fromBase64Url(body)
    } else {
      return null
    }

    if (!jsonBytes) return null
    const parsed = JSON.parse(
      new TextDecoder().decode(jsonBytes),
    ) as Partial<CompactChallengePayload>

    if (
      parsed.v !== 1 ||
      typeof parsed.tr !== 'string' ||
      typeof parsed.c !== 'string' ||
      typeof parsed.tt !== 'number' ||
      !Number.isFinite(parsed.tt) ||
      !Array.isArray(parsed.d) ||
      parsed.d.length < 14 ||
      parsed.d.length % 7 !== 0
    ) {
      return null
    }

    if (!TRACKS.some((t) => t.id === parsed.tr)) return null
    const carValid = CARS.some((car) => car.id === parsed.c)
    const carId: CarId = carValid ? (parsed.c as CarId) : 'dune-hauler'

    const frames: GhostFrame[] = []
    let accT = 0
    let accX = 0
    let accY = 0
    let accZ = 0
    let accP = 0

    for (let i = 0; i < parsed.d.length; i += 7) {
      const dt = parsed.d[i]
      const dx = parsed.d[i + 1]
      const dy = parsed.d[i + 2]
      const dz = parsed.d[i + 3]
      const yaw = parsed.d[i + 4]
      const roll = parsed.d[i + 5]
      const dp = parsed.d[i + 6]

      if (
        ![dt, dx, dy, dz, yaw, roll, dp].every(
          (n) => typeof n === 'number' && Number.isFinite(n),
        )
      ) {
        return null
      }

      if (i === 0) {
        accT = dt
        accX = dx
        accY = dy
        accZ = dz
        accP = dp
      } else {
        accT += dt
        accX += dx
        accY += dy
        accZ += dz
        accP += dp
      }

      frames.push([
        accT / 100,
        accX / 10,
        accY / 10,
        accZ / 10,
        yaw / 100,
        roll / 100,
        Math.max(0, Math.min(1, accP / 1000)),
      ])
    }

    return {
      version: 1,
      trackId: parsed.tr,
      carId,
      racerName:
        typeof parsed.n === 'string' ? sanitizeRacerName(parsed.n) : 'FRIEND',
      totalTime: parsed.tt / 100,
      frames,
    }
  } catch {
    return null
  }
}

export function buildChallengeUrl(encoded: string): string {
  return `${window.location.origin}${window.location.pathname}#challenge=${encoded}`
}

export function extractChallengeFromHash(hash: string): string | null {
  if (!hash || !hash.startsWith('#challenge=')) return null
  const token = hash.slice('#challenge='.length).trim()
  return token.length > 0 ? token : null
}
