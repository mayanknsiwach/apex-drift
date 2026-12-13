import {
  get,
  off,
  onDisconnect,
  onValue,
  ref,
  remove,
  set,
  update,
} from 'firebase/database'
import type { Database, Unsubscribe } from 'firebase/database'
import { getRealtimeDb, isFirebaseConfigured } from '../config/firebase'
import type {
  CarId,
  CarState,
  MultiplayerStanding,
  MultiplayerTelemetry,
  PlayerLiveState,
  RoomData,
  RoomPlayer,
  RoomStatus,
} from '../types/game'
import { sanitizeRacerName } from '../utils/storage'

export const SLOT_COLORS = ['#F97316', '#0284C7', '#10B981', '#EF4444'] as const
export const GRID_LATERAL_OFFSETS = [-3.6, -1.2, 1.2, 3.6] as const

const ROOM_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const BROADCAST_INTERVAL_MS = 80 // ~12Hz
const INTERP_DELAY_MS = 100
const MAX_EXTRAP_MS = 120

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * t
}

function createLocalPlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`
  }
  return `p_${Math.random().toString(36).slice(2, 12)}`
}

function generateRoomCode(): string {
  let code = ''
  for (let i = 0; i < 4; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)]
  }
  return code
}

export interface InterpolatedRival {
  id: string
  name: string
  carId: CarId
  slot: number
  colorHex: string
  x: number
  y: number
  z: number
  yaw: number
  roll: number
  isDrifting: boolean
  isBoosting: boolean
}

export interface MultiplayerCallbacks {
  onRoomUpdated?: (telemetry: MultiplayerTelemetry) => void
  onTrackChanged?: (trackId: string) => void
  onStatusChanged?: (status: RoomStatus, startAt: number, trackId: string) => void
}

export class MultiplayerManager {
  public readonly localPlayerId: string
  private readonly callbacks: MultiplayerCallbacks
  private db: Database | null = null
  private serverTimeOffset = 0
  private offsetUnsub: Unsubscribe | null = null
  private roomUnsub: Unsubscribe | null = null

  private roomCode: string | null = null
  private roomData: RoomData | null = null
  private lastStatus: RoomStatus | null = null
  private lastTrackId = 'coastal-viaduct'
  private lastBroadcastMs = 0
  private lastError: string | null = null

  // Buffer last 3 network snapshots per remote player for 100ms interpolation
  private readonly snapshotBuffers = new Map<string, PlayerLiveState[]>()
  private readonly lastSeenTs = new Map<string, number>()

  constructor(callbacks: MultiplayerCallbacks = {}) {
    this.localPlayerId = createLocalPlayerId()
    this.callbacks = callbacks
    this.initServerClock()
  }

  private initServerClock(): void {
    this.db = getRealtimeDb()
    if (!this.db) return
    try {
      const offsetRef = ref(this.db, '.info/serverTimeOffset')
      this.offsetUnsub = onValue(offsetRef, (snap) => {
        const val = snap.val()
        if (typeof val === 'number' && Number.isFinite(val)) {
          this.serverTimeOffset = val
        }
      })
    } catch {
      this.db = null
    }
  }

  public getServerNow(): number {
    return Date.now() + this.serverTimeOffset
  }

  public isConfigured(): boolean {
    return isFirebaseConfigured()
  }

  public isInRoom(): boolean {
    return this.roomCode !== null && this.roomData !== null
  }

  public getRoomCode(): string | null {
    return this.roomCode
  }

  public clearError(): void {
    this.lastError = null
    this.emitTelemetry()
  }

  public async createRoom(
    rawName: string,
    carId: CarId,
    trackId: string,
  ): Promise<{ ok: boolean; code?: string; error?: string }> {
    const db = this.db ?? getRealtimeDb()
    this.db = db
    if (!db) {
      const msg = 'Online multiplayer is offline or Firebase is not configured.'
      this.lastError = msg
      this.emitTelemetry()
      return { ok: false, error: msg }
    }

    await this.leaveRoom()
    this.lastError = null

    const name = sanitizeRacerName(rawName)
    let code = ''
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = generateRoomCode()
      const existing = await get(ref(db, `rooms/${candidate}`))
      if (!existing.exists()) {
        code = candidate
        break
      }
    }
    if (!code) {
      const msg = 'Could not allocate a room code. Please try again.'
      this.lastError = msg
      this.emitTelemetry()
      return { ok: false, error: msg }
    }

    const now = this.getServerNow()
    const payload: RoomData = {
      hostId: this.localPlayerId,
      trackId,
      status: 'LOBBY',
      startAt: 0,
      createdAt: now,
      players: {
        [this.localPlayerId]: {
          name,
          carId,
          slot: 0,
          colorHex: SLOT_COLORS[0],
          finished: false,
          finishTime: null,
        },
      },
    }

    try {
      await set(ref(db, `rooms/${code}`), payload)
      this.attachRoomListener(db, code)
      return { ok: true, code }
    } catch {
      const msg = 'Network error creating room. Check connection.'
      this.lastError = msg
      this.emitTelemetry()
      return { ok: false, error: msg }
    }
  }

  public async joinRoom(
    rawCode: string,
    rawName: string,
    carId: CarId,
  ): Promise<{ ok: boolean; error?: string }> {
    const db = this.db ?? getRealtimeDb()
    this.db = db
    if (!db) {
      const msg = 'Online multiplayer is offline or Firebase is not configured.'
      this.lastError = msg
      this.emitTelemetry()
      return { ok: false, error: msg }
    }

    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (code.length !== 4) {
      const msg = 'Enter a valid 4-character room code.'
      this.lastError = msg
      this.emitTelemetry()
      return { ok: false, error: msg }
    }

    if (this.roomCode === code && this.roomData) {
      return { ok: true }
    }

    await this.leaveRoom()
    this.lastError = null

    try {
      const roomRef = ref(db, `rooms/${code}`)
      const snap = await get(roomRef)
      if (!snap.exists()) {
        const msg = `Room ${code} not found.`
        this.lastError = msg
        this.emitTelemetry()
        return { ok: false, error: msg }
      }

      const data = snap.val() as RoomData
      if (data.status === 'RACING' || data.status === 'COUNTDOWN') {
        const msg = 'Race already in progress — wait for lobby'
        this.lastError = msg
        this.emitTelemetry()
        return { ok: false, error: msg }
      }

      const players = data.players ?? {}
      const count = Object.keys(players).length
      if (count >= 4) {
        const msg = `Room ${code} is full (4/4 players).`
        this.lastError = msg
        this.emitTelemetry()
        return { ok: false, error: msg }
      }

      const usedSlots = new Set(Object.values(players).map((p) => p.slot))
      let assignedSlot = 0
      while (usedSlots.has(assignedSlot) && assignedSlot < 3) {
        assignedSlot++
      }

      const playerPayload = {
        name: sanitizeRacerName(rawName),
        carId,
        slot: assignedSlot,
        colorHex: SLOT_COLORS[assignedSlot] ?? SLOT_COLORS[0],
        finished: false,
        finishTime: null,
      }

      await set(ref(db, `rooms/${code}/players/${this.localPlayerId}`), playerPayload)
      this.attachRoomListener(db, code)
      return { ok: true }
    } catch {
      const msg = 'Could not join room. Check connection.'
      this.lastError = msg
      this.emitTelemetry()
      return { ok: false, error: msg }
    }
  }

  private attachRoomListener(db: Database, code: string): void {
    this.roomCode = code
    this.lastStatus = null
    this.snapshotBuffers.clear()
    this.lastSeenTs.clear()

    const roomRef = ref(db, `rooms/${code}`)
    const playerRef = ref(db, `rooms/${code}/players/${this.localPlayerId}`)

    try {
      void onDisconnect(playerRef).remove()
    } catch {
      // Ignore onDisconnect errors in mock/offline environments
    }

    this.roomUnsub = onValue(roomRef, (snap) => {
      if (!snap.exists()) {
        this.cleanupRoomState('Room closed.')
        return
      }

      const data = snap.val() as RoomData
      this.roomData = data
      const playersMap = data.players ?? {}
      const entries = Object.entries(playersMap)

      if (entries.length === 0) {
        void remove(roomRef).catch(() => {})
        this.cleanupRoomState(null)
        return
      }

      // Auto-promote lowest-slot surviving player if host disconnected
      if (!playersMap[data.hostId]) {
        const sorted = [...entries].sort((a, b) => a[1].slot - b[1].slot)
        const nextHostId = sorted[0]?.[0]
        if (nextHostId === this.localPlayerId) {
          void update(roomRef, { hostId: this.localPlayerId }).catch(() => {})
        }
      }

      // Buffer snapshots for remote players
      const activeRemoteIds = new Set<string>()
      for (const [pid, p] of entries) {
        if (pid === this.localPlayerId) continue
        activeRemoteIds.add(pid)
        if (p.state && typeof p.state.ts === 'number') {
          const prevTs = this.lastSeenTs.get(pid) ?? -1
          if (p.state.ts > prevTs) {
            this.lastSeenTs.set(pid, p.state.ts)
            const buf = this.snapshotBuffers.get(pid) ?? []
            buf.push({ ...p.state })
            if (buf.length > 3) buf.shift()
            this.snapshotBuffers.set(pid, buf)
          }
        }
      }
      for (const existingId of Array.from(this.snapshotBuffers.keys())) {
        if (!activeRemoteIds.has(existingId)) {
          this.snapshotBuffers.delete(existingId)
          this.lastSeenTs.delete(existingId)
        }
      }

      if (data.trackId && data.trackId !== this.lastTrackId) {
        this.lastTrackId = data.trackId
        this.callbacks.onTrackChanged?.(data.trackId)
      }

      if (data.status !== this.lastStatus) {
        this.lastStatus = data.status
        this.callbacks.onStatusChanged?.(data.status, data.startAt ?? 0, data.trackId)
      }

      this.emitTelemetry()
    })
  }

  private cleanupRoomState(errorMsg: string | null): void {
    if (this.roomUnsub) {
      this.roomUnsub()
      this.roomUnsub = null
    }
    this.roomCode = null
    this.roomData = null
    this.lastStatus = null
    this.snapshotBuffers.clear()
    this.lastSeenTs.clear()
    this.lastError = errorMsg
    this.emitTelemetry()
  }

  public async leaveRoom(): Promise<void> {
    const db = this.db
    const code = this.roomCode
    const data = this.roomData

    if (this.roomUnsub) {
      this.roomUnsub()
      this.roomUnsub = null
    }

    this.roomCode = null
    this.roomData = null
    this.lastStatus = null
    this.snapshotBuffers.clear()
    this.lastSeenTs.clear()
    this.lastError = null

    if (db && code) {
      const roomRef = ref(db, `rooms/${code}`)
      const playerRef = ref(db, `rooms/${code}/players/${this.localPlayerId}`)
      try {
        await onDisconnect(playerRef).cancel()
      } catch {
        // Ignore cancel errors
      }

      try {
        const players = data?.players ?? {}
        const remaining = Object.entries(players).filter(
          ([pid]) => pid !== this.localPlayerId,
        )
        if (remaining.length === 0) {
          await remove(roomRef)
        } else {
          if (data?.hostId === this.localPlayerId) {
            const nextHost = [...remaining].sort((a, b) => a[1].slot - b[1].slot)[0][0]
            await update(roomRef, { hostId: nextHost })
          }
          await remove(playerRef)
        }
      } catch {
        // Ignore cleanup network errors
      }
    }

    this.emitTelemetry()
  }

  public setRoomTrack(trackId: string): void {
    if (!this.db || !this.roomCode || !this.isHost()) return
    void update(ref(this.db, `rooms/${this.roomCode}`), { trackId }).catch(() => {})
  }

  public syncLocalLoadout(name: string, carId: CarId): void {
    if (!this.db || !this.roomCode || !this.roomData) return
    if (this.roomData.status !== 'LOBBY') return
    void update(
      ref(this.db, `rooms/${this.roomCode}/players/${this.localPlayerId}`),
      { name: sanitizeRacerName(name), carId },
    ).catch(() => {})
  }

  public startRace(): void {
    if (!this.db || !this.roomCode || !this.roomData || !this.isHost()) return
    const startAt = this.getServerNow() + 3500
    const updates: Record<string, unknown> = {
      status: 'COUNTDOWN',
      startAt,
    }
    const players = this.roomData.players ?? {}
    for (const pid of Object.keys(players)) {
      updates[`players/${pid}/finished`] = false
      updates[`players/${pid}/finishTime`] = null
      updates[`players/${pid}/state`] = null
    }
    this.snapshotBuffers.clear()
    this.lastSeenTs.clear()
    void update(ref(this.db, `rooms/${this.roomCode}`), updates).catch(() => {})
  }

  public promoteStatusToRacing(): void {
    if (!this.db || !this.roomCode || !this.roomData) return
    if (this.roomData.status === 'COUNTDOWN' && this.isHost()) {
      void update(ref(this.db, `rooms/${this.roomCode}`), {
        status: 'RACING',
      }).catch(() => {})
    }
  }

  public returnToLobby(): void {
    if (!this.db || !this.roomCode || !this.roomData || !this.isHost()) return
    const updates: Record<string, unknown> = {
      status: 'LOBBY',
      startAt: 0,
    }
    const players = this.roomData.players ?? {}
    for (const pid of Object.keys(players)) {
      updates[`players/${pid}/finished`] = false
      updates[`players/${pid}/finishTime`] = null
      updates[`players/${pid}/state`] = null
    }
    void update(ref(this.db, `rooms/${this.roomCode}`), updates).catch(() => {})
  }

  public broadcastState(car: CarState): void {
    if (!this.db || !this.roomCode || !this.roomData) return
    if (
      this.roomData.status !== 'COUNTDOWN' &&
      this.roomData.status !== 'RACING'
    ) {
      return
    }

    const nowMs = performance.now()
    if (nowMs - this.lastBroadcastMs < BROADCAST_INTERVAL_MS) return
    this.lastBroadcastMs = nowMs

    const payload: PlayerLiveState = {
      x: round2(car.x),
      y: round2(car.y),
      z: round2(car.z),
      yaw: round2(car.yaw),
      roll: round2(car.bodyRoll),
      speed: round2(car.speed),
      progress: round3(car.progress),
      isDrifting: car.isDrifting,
      isBoosting: car.isBoosting,
      ts: this.getServerNow(),
    }

    void update(
      ref(this.db, `rooms/${this.roomCode}/players/${this.localPlayerId}`),
      { state: payload },
    ).catch(() => {})
  }

  public reportFinished(finishTime: number): number {
    const rounded = round2(finishTime)
    let finishedAhead = 0
    const players = this.roomData?.players ?? {}
    for (const [pid, p] of Object.entries(players)) {
      if (pid === this.localPlayerId) continue
      if (p.finished && typeof p.finishTime === 'number' && p.finishTime <= rounded) {
        finishedAhead += 1
      }
    }
    const placementRank = Math.min(4, finishedAhead + 1)

    if (this.db && this.roomCode && this.roomData) {
      void update(
        ref(this.db, `rooms/${this.roomCode}/players/${this.localPlayerId}`),
        {
          finished: true,
          finishTime: rounded,
          'state/progress': 1,
          'state/ts': this.getServerNow(),
        },
      ).catch(() => {})
    }
    return placementRank
  }

  public isHost(): boolean {
    return Boolean(this.roomData && this.roomData.hostId === this.localPlayerId)
  }

  public getLocalSlot(): number {
    const p = this.roomData?.players?.[this.localPlayerId]
    return p ? p.slot : 0
  }

  public getStartAt(): number {
    return this.roomData?.startAt ?? 0
  }

  public getInterpolatedRivals(): InterpolatedRival[] {
    if (!this.roomData?.players) return []
    const renderTs = this.getServerNow() - INTERP_DELAY_MS
    const rivals: InterpolatedRival[] = []

    for (const [pid, p] of Object.entries(this.roomData.players)) {
      if (pid === this.localPlayerId) continue
      const buf = this.snapshotBuffers.get(pid)
      if (!buf || buf.length === 0) continue

      const latest = buf[buf.length - 1]
      let x = latest.x
      let y = latest.y
      let z = latest.z
      let yaw = latest.yaw
      let roll = latest.roll

      if (renderTs <= buf[0].ts) {
        const f = buf[0]
        x = f.x
        y = f.y
        z = f.z
        yaw = f.yaw
        roll = f.roll
      } else if (renderTs <= latest.ts) {
        // Interpolate between surrounding snapshots
        for (let i = 0; i < buf.length - 1; i++) {
          const a = buf[i]
          const b = buf[i + 1]
          if (renderTs >= a.ts && renderTs <= b.ts) {
            const span = Math.max(1, b.ts - a.ts)
            const t = (renderTs - a.ts) / span
            x = lerp(a.x, b.x, t)
            y = lerp(a.y, b.y, t)
            z = lerp(a.z, b.z, t)
            yaw = lerpAngle(a.yaw, b.yaw, t)
            roll = lerp(a.roll, b.roll, t)
            break
          }
        }
      } else {
        // Bounded extrapolation (max 120ms) if packet arrives slightly late
        const extrapMs = Math.min(MAX_EXTRAP_MS, renderTs - latest.ts)
        const extrapSec = extrapMs / 1000
        if (buf.length >= 2) {
          const prev = buf[buf.length - 2]
          const dtSec = Math.max(0.02, (latest.ts - prev.ts) / 1000)
          const vx = (latest.x - prev.x) / dtSec
          const vz = (latest.z - prev.z) / dtSec
          x = latest.x + vx * extrapSec
          z = latest.z + vz * extrapSec
        } else {
          x = latest.x + Math.sin(latest.yaw) * latest.speed * extrapSec
          z = latest.z + Math.cos(latest.yaw) * latest.speed * extrapSec
        }
      }

      rivals.push({
        id: pid,
        name: p.name,
        carId: p.carId,
        slot: p.slot,
        colorHex: p.colorHex || SLOT_COLORS[p.slot] || SLOT_COLORS[0],
        x,
        y,
        z,
        yaw,
        roll,
        isDrifting: latest.isDrifting,
        isBoosting: latest.isBoosting,
      })
    }

    return rivals
  }

  public getTelemetry(
    localProgressOverride?: number,
    countdownText: string | null = null,
    countdownLocked = false,
  ): MultiplayerTelemetry {
    const playersMap = this.roomData?.players ?? {}
    const list: RoomPlayer[] = Object.entries(playersMap).map(([id, p]) => ({
      id,
      name: p.name,
      carId: p.carId,
      slot: p.slot,
      colorHex: p.colorHex || SLOT_COLORS[p.slot] || SLOT_COLORS[0],
      finished: Boolean(p.finished),
      finishTime: typeof p.finishTime === 'number' ? p.finishTime : null,
      state: p.state,
    }))

    // Standings: finished players sorted by finishTime asc, then racing players by progress desc
    const sorted = [...list].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishTime ?? 9999) - (b.finishTime ?? 9999)
      }
      if (a.finished) return -1
      if (b.finished) return 1

      const pA =
        a.id === this.localPlayerId && localProgressOverride !== undefined
          ? localProgressOverride
          : (a.state?.progress ?? 0)
      const pB =
        b.id === this.localPlayerId && localProgressOverride !== undefined
          ? localProgressOverride
          : (b.state?.progress ?? 0)
      if (Math.abs(pB - pA) > 1e-4) return pB - pA
      return a.slot - b.slot
    })

    const standings: MultiplayerStanding[] = sorted.map((p, idx) => ({
      id: p.id,
      name: p.name,
      carId: p.carId,
      slot: p.slot,
      colorHex: p.colorHex,
      finished: p.finished,
      finishTime: p.finishTime,
      progress:
        p.id === this.localPlayerId && localProgressOverride !== undefined
          ? localProgressOverride
          : (p.state?.progress ?? 0),
      rank: idx + 1,
    }))

    const localStanding = standings.find((s) => s.id === this.localPlayerId)

    return {
      isConfigured: this.isConfigured(),
      connected: Boolean(this.db),
      roomCode: this.roomCode,
      localPlayerId: this.localPlayerId,
      hostId: this.roomData?.hostId ?? null,
      isHost: this.isHost(),
      trackId: this.roomData?.trackId ?? this.lastTrackId,
      status: this.roomData?.status ?? null,
      countdownText,
      countdownLocked,
      standings,
      localRank: localStanding?.rank ?? 1,
      error: this.lastError,
    }
  }

  private emitTelemetry(): void {
    this.callbacks.onRoomUpdated?.(this.getTelemetry())
  }

  public dispose(): void {
    void this.leaveRoom()
    if (this.offsetUnsub) {
      off(ref(this.db!, '.info/serverTimeOffset'))
      this.offsetUnsub()
      this.offsetUnsub = null
    }
  }
}
