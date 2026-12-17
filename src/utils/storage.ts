import {
  createAllStockUpgrades,
  createStockUpgrades,
  MAX_UPGRADE_LEVEL,
} from '../config/cars'
import type {
  CarId,
  CarUpgradeLevels,
  GhostFrame,
  GhostRecording,
  HandlingMode,
  MedalTier,
  PaintId,
  SaveData,
  TrackStarsEntry,
} from '../types/game'
import { cgDataGetItem, cgDataSetItem } from './crazyGames'
import {
  generateDailyMissions,
  getLocalDateKey,
  normalizeDailyMissions,
  syncDailyState,
} from './dailySystem'

const SAVE_KEY = 'apex_drift_save_v1'
const GHOST_KEY_PREFIX = 'apex_drift_ghost_'

export const STAR_FIRST_TIME_BONUS = 30
export const MAX_TOTAL_STARS = 15

const ALL_CAR_IDS: ReadonlyArray<CarId> = [
  'dune-hauler',
  'apex-hatch',
  'solstice-wedge',
  'ridge-runner',
]

const ALL_TRACK_IDS: ReadonlyArray<string> = [
  'coastal-viaduct',
  'canyon-switchbacks',
  'harbor-highway',
  'glacier-ridge',
  'sky-arch-gauntlet',
]

const DEFAULT_UNLOCKED_TRACKS = ['coastal-viaduct']
const DEFAULT_UNLOCKED_CARS: CarId[] = ['dune-hauler']
const DEFAULT_UNLOCKED_PAINTS: PaintId[] = ['stock']

const MEDAL_RANK: Record<MedalTier, number> = {
  NONE: 0,
  BRONZE: 1,
  SILVER: 2,
  GOLD: 3,
}

export function sanitizeRacerName(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 12)
  return cleaned.trim().length > 0 ? cleaned : 'DRIVER'
}

function clampUpgradeLevel(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0
  return Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(v)))
}

function normalizeUpgrades(raw: unknown): Record<CarId, CarUpgradeLevels> {
  const result = createAllStockUpgrades()
  if (!raw || typeof raw !== 'object') return result
  const rec = raw as Record<string, Partial<CarUpgradeLevels> | undefined>
  for (const carId of ALL_CAR_IDS) {
    const entry = rec[carId]
    if (entry && typeof entry === 'object') {
      result[carId] = {
        engine: clampUpgradeLevel(entry.engine),
        tires: clampUpgradeLevel(entry.tires),
        turbo: clampUpgradeLevel(entry.turbo),
      }
    }
  }
  return result
}

export function createEmptyTrackStars(): TrackStarsEntry {
  return { winner: false, driftMaster: false, goldTime: false }
}

function normalizeTrackStars(raw: unknown): Record<string, TrackStarsEntry> {
  const result: Record<string, TrackStarsEntry> = {}
  if (!raw || typeof raw !== 'object') return result
  const rec = raw as Record<string, Partial<TrackStarsEntry> | undefined>
  for (const trackId of ALL_TRACK_IDS) {
    const entry = rec[trackId]
    if (entry && typeof entry === 'object') {
      result[trackId] = {
        winner: Boolean(entry.winner),
        driftMaster: Boolean(entry.driftMaster),
        goldTime: Boolean(entry.goldTime),
      }
    }
  }
  return result
}

export function getTrackStars(save: SaveData, trackId: string): TrackStarsEntry {
  return save.trackStars[trackId] ?? createEmptyTrackStars()
}

export function getTrackStarCount(entry: TrackStarsEntry | undefined): number {
  if (!entry) return 0
  return (entry.winner ? 1 : 0) + (entry.driftMaster ? 1 : 0) + (entry.goldTime ? 1 : 0)
}

export function getTotalStarCount(trackStars: Record<string, TrackStarsEntry>): number {
  let total = 0
  for (const trackId of ALL_TRACK_IDS) {
    total += getTrackStarCount(trackStars[trackId])
  }
  return total
}

export function getLatestUnlockedTrackId(save: SaveData): string {
  for (let i = ALL_TRACK_IDS.length - 1; i >= 0; i--) {
    if (save.unlockedTrackIds.includes(ALL_TRACK_IDS[i])) {
      return ALL_TRACK_IDS[i]
    }
  }
  return ALL_TRACK_IDS[0]
}

function normalizePaints(
  raw: unknown,
  goldUnlocked: boolean,
): PaintId[] {
  const valid = new Set<PaintId>(DEFAULT_UNLOCKED_PAINTS)
  if (Array.isArray(raw)) {
    for (const p of raw) {
      if (
        p === 'stock' ||
        p === 'sunset-metallic' ||
        p === 'glacier-chrome' ||
        p === 'apex-gold'
      ) {
        valid.add(p)
      }
    }
  }
  if (goldUnlocked) {
    valid.add('apex-gold')
  }
  return Array.from(valid)
}

export function createDefaultSave(): SaveData {
  const todayKey = getLocalDateKey()
  return {
    racerName: 'DRIVER',
    ghostEnabled: true,
    totalCoins: 0,
    bestTimes: {},
    bestMedals: {},
    unlockedTrackIds: [...DEFAULT_UNLOCKED_TRACKS],
    unlockedCarIds: [...DEFAULT_UNLOCKED_CARS],
    selectedCarId: 'dune-hauler',
    handlingMode: 'ARCADE',
    upgrades: createAllStockUpgrades(),
    trackStars: {},
    goldFinishUnlocked: false,
    useGoldFinish: false,
    hasCompletedOnboarding: false,
    dailyStreak: 1,
    lastLoginDate: todayKey,
    claimedToday: false,
    dailyMissions: generateDailyMissions(todayKey),
    unlockedPaints: [...DEFAULT_UNLOCKED_PAINTS],
    equippedPaint: 'stock',
    proSpecUnlocked: false,
    useProSpec: false,
    endlessBestScore: 0,
    endlessBestCheckpoints: 0,
    totalRacesCompleted: 0,
  }
}

function parseSaveData(raw: string | null): SaveData {
  const defaults = createDefaultSave()
  const todayKey = getLocalDateKey()
  if (!raw) return defaults
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>

    const unlockedTracks = new Set<string>([
      ...DEFAULT_UNLOCKED_TRACKS,
      ...(Array.isArray(parsed.unlockedTrackIds) ? parsed.unlockedTrackIds : []),
    ])
    const unlockedCars = new Set<CarId>([
      ...DEFAULT_UNLOCKED_CARS,
      ...(Array.isArray(parsed.unlockedCarIds) ? (parsed.unlockedCarIds as CarId[]) : []),
    ])

    const selectedCar: CarId =
      parsed.selectedCarId && unlockedCars.has(parsed.selectedCarId)
        ? parsed.selectedCarId
        : 'dune-hauler'

    const handlingMode: HandlingMode =
      parsed.handlingMode === 'PRO' ? 'PRO' : 'ARCADE'

    const upgrades = normalizeUpgrades(parsed.upgrades)
    const trackStars = normalizeTrackStars(parsed.trackStars)
    const totalStars = getTotalStarCount(trackStars)
    const goldFinishUnlocked = Boolean(parsed.goldFinishUnlocked) || totalStars >= MAX_TOTAL_STARS
    const unlockedPaints = normalizePaints(parsed.unlockedPaints, goldFinishUnlocked)

    let equippedPaint: PaintId = 'stock'
    if (
      parsed.equippedPaint &&
      unlockedPaints.includes(parsed.equippedPaint)
    ) {
      equippedPaint = parsed.equippedPaint
    } else if (goldFinishUnlocked && Boolean(parsed.useGoldFinish)) {
      equippedPaint = 'apex-gold'
    }

    const useGoldFinish = equippedPaint === 'apex-gold' && goldFinishUnlocked
    const proSpecUnlocked = Boolean(parsed.proSpecUnlocked)
    const useProSpec = proSpecUnlocked && Boolean(parsed.useProSpec)

    const hasCompletedOnboarding =
      Boolean(parsed.hasCompletedOnboarding) ||
      Object.keys(parsed.bestTimes ?? {}).length > 0 ||
      totalStars > 0

    const rawStreak =
      typeof parsed.dailyStreak === 'number' && Number.isFinite(parsed.dailyStreak)
        ? Math.max(1, Math.min(7, Math.floor(parsed.dailyStreak)))
        : 1

    const save: SaveData = {
      racerName:
        typeof parsed.racerName === 'string'
          ? sanitizeRacerName(parsed.racerName)
          : 'DRIVER',
      ghostEnabled:
        typeof parsed.ghostEnabled === 'boolean' ? parsed.ghostEnabled : true,
      totalCoins:
        typeof parsed.totalCoins === 'number' && Number.isFinite(parsed.totalCoins)
          ? Math.max(0, Math.floor(parsed.totalCoins))
          : 0,
      bestTimes:
        parsed.bestTimes && typeof parsed.bestTimes === 'object'
          ? parsed.bestTimes
          : {},
      bestMedals:
        parsed.bestMedals && typeof parsed.bestMedals === 'object'
          ? parsed.bestMedals
          : {},
      unlockedTrackIds: Array.from(unlockedTracks),
      unlockedCarIds: Array.from(unlockedCars),
      selectedCarId: selectedCar,
      handlingMode,
      upgrades,
      trackStars,
      goldFinishUnlocked,
      useGoldFinish,
      hasCompletedOnboarding,
      dailyStreak: rawStreak,
      lastLoginDate:
        typeof parsed.lastLoginDate === 'string' ? parsed.lastLoginDate : null,
      claimedToday: Boolean(parsed.claimedToday),
      dailyMissions: normalizeDailyMissions(parsed.dailyMissions, todayKey),
      unlockedPaints,
      equippedPaint,
      proSpecUnlocked,
      useProSpec,
      endlessBestScore:
        typeof parsed.endlessBestScore === 'number' &&
        Number.isFinite(parsed.endlessBestScore)
          ? Math.max(0, Math.floor(parsed.endlessBestScore))
          : 0,
      endlessBestCheckpoints:
        typeof parsed.endlessBestCheckpoints === 'number' &&
        Number.isFinite(parsed.endlessBestCheckpoints)
          ? Math.max(0, Math.floor(parsed.endlessBestCheckpoints))
          : 0,
      totalRacesCompleted:
        typeof parsed.totalRacesCompleted === 'number' &&
        Number.isFinite(parsed.totalRacesCompleted)
          ? Math.max(0, Math.floor(parsed.totalRacesCompleted))
          : Object.keys(parsed.bestTimes ?? {}).length,
    }

    return syncDailyState(save, todayKey)
  } catch {
    return defaults
  }
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY)
    return parseSaveData(raw)
  } catch {
    return createDefaultSave()
  }
}

export function writeSaveData(save: SaveData): void {
  const serialized = JSON.stringify(save)
  try {
    window.localStorage.setItem(SAVE_KEY, serialized)
  } catch {
    // Ignore storage quota / sandbox errors
  }
  cgDataSetItem(SAVE_KEY, serialized)
}

export function hydrateSaveFromCrazyData(): SaveData | null {
  const cloudRaw = cgDataGetItem(SAVE_KEY)
  if (!cloudRaw) {
    // Mirror existing local progress up to CrazyGames cloud save
    const current = loadSaveData()
    cgDataSetItem(SAVE_KEY, JSON.stringify(current))
    return null
  }

  const local = loadSaveData()
  const cloud = parseSaveData(cloudRaw)

  const mergedTimes: Record<string, number> = { ...local.bestTimes }
  for (const [tid, t] of Object.entries(cloud.bestTimes)) {
    if (typeof t === 'number' && Number.isFinite(t)) {
      mergedTimes[tid] =
        mergedTimes[tid] !== undefined ? Math.min(mergedTimes[tid], t) : t
    }
  }

  const mergedMedals: Record<string, MedalTier> = { ...local.bestMedals }
  for (const [tid, m] of Object.entries(cloud.bestMedals)) {
    mergedMedals[tid] = getBetterMedal(mergedMedals[tid], m)
  }

  const unlockedTracks = Array.from(
    new Set([...local.unlockedTrackIds, ...cloud.unlockedTrackIds]),
  )
  const unlockedCars = Array.from(
    new Set<CarId>([...local.unlockedCarIds, ...cloud.unlockedCarIds]),
  )

  const mergedUpgrades = createAllStockUpgrades()
  for (const cid of ALL_CAR_IDS) {
    const lu = local.upgrades[cid] ?? createStockUpgrades()
    const cu = cloud.upgrades[cid] ?? createStockUpgrades()
    mergedUpgrades[cid] = {
      engine: Math.max(lu.engine, cu.engine),
      tires: Math.max(lu.tires, cu.tires),
      turbo: Math.max(lu.turbo, cu.turbo),
    }
  }

  const mergedStars: Record<string, TrackStarsEntry> = {}
  for (const tid of ALL_TRACK_IDS) {
    const ls = local.trackStars[tid] ?? createEmptyTrackStars()
    const cs = cloud.trackStars[tid] ?? createEmptyTrackStars()
    if (ls.winner || ls.driftMaster || ls.goldTime || cs.winner || cs.driftMaster || cs.goldTime) {
      mergedStars[tid] = {
        winner: ls.winner || cs.winner,
        driftMaster: ls.driftMaster || cs.driftMaster,
        goldTime: ls.goldTime || cs.goldTime,
      }
    }
  }

  const totalStars = getTotalStarCount(mergedStars)
  const goldFinishUnlocked =
    local.goldFinishUnlocked || cloud.goldFinishUnlocked || totalStars >= MAX_TOTAL_STARS
  const unlockedPaints = normalizePaints(
    [...local.unlockedPaints, ...cloud.unlockedPaints],
    goldFinishUnlocked,
  )
  const proSpecUnlocked = local.proSpecUnlocked || cloud.proSpecUnlocked

  const localIsFresh =
    local.totalCoins === 0 &&
    Object.keys(local.bestTimes).length === 0 &&
    totalStars === 0 &&
    local.totalRacesCompleted === 0 &&
    local.unlockedCarIds.length <= DEFAULT_UNLOCKED_CARS.length

  const mergedMissions =
    cloud.dailyMissions.date === local.dailyMissions.date
      ? {
          date: local.dailyMissions.date,
          chestClaimed:
            local.dailyMissions.chestClaimed || cloud.dailyMissions.chestClaimed,
          missions: local.dailyMissions.missions.map((lm, i) => {
            const cm = cloud.dailyMissions.missions[i]
            if (!cm || cm.id !== lm.id) return lm
            return {
              ...lm,
              progress: Math.max(lm.progress, cm.progress),
              claimed: lm.claimed || cm.claimed,
            }
          }),
        }
      : localIsFresh
        ? cloud.dailyMissions
        : local.dailyMissions

  const chosenPaint = localIsFresh ? cloud.equippedPaint : local.equippedPaint
  const safePaint = unlockedPaints.includes(chosenPaint) ? chosenPaint : 'stock'

  const mergedRaw: SaveData = {
    racerName: localIsFresh ? cloud.racerName : local.racerName,
    ghostEnabled: localIsFresh ? cloud.ghostEnabled : local.ghostEnabled,
    totalCoins: Math.max(local.totalCoins, cloud.totalCoins),
    bestTimes: mergedTimes,
    bestMedals: mergedMedals,
    unlockedTrackIds: unlockedTracks,
    unlockedCarIds: unlockedCars,
    selectedCarId: localIsFresh ? cloud.selectedCarId : local.selectedCarId,
    handlingMode: localIsFresh ? cloud.handlingMode : local.handlingMode,
    upgrades: mergedUpgrades,
    trackStars: mergedStars,
    goldFinishUnlocked,
    useGoldFinish: safePaint === 'apex-gold' && goldFinishUnlocked,
    hasCompletedOnboarding:
      local.hasCompletedOnboarding || cloud.hasCompletedOnboarding,
    dailyStreak: Math.max(local.dailyStreak, cloud.dailyStreak),
    lastLoginDate:
      cloud.lastLoginDate &&
      (!local.lastLoginDate || cloud.lastLoginDate > local.lastLoginDate)
        ? cloud.lastLoginDate
        : local.lastLoginDate,
    claimedToday: local.claimedToday || cloud.claimedToday,
    dailyMissions: mergedMissions,
    unlockedPaints,
    equippedPaint: safePaint,
    proSpecUnlocked,
    useProSpec:
      proSpecUnlocked && (localIsFresh ? cloud.useProSpec : local.useProSpec),
    endlessBestScore: Math.max(local.endlessBestScore, cloud.endlessBestScore),
    endlessBestCheckpoints: Math.max(
      local.endlessBestCheckpoints,
      cloud.endlessBestCheckpoints,
    ),
    totalRacesCompleted: Math.max(
      local.totalRacesCompleted,
      cloud.totalRacesCompleted,
    ),
  }

  const merged = syncDailyState(mergedRaw)
  writeSaveData(merged)
  return merged
}

function isValidGhostFrame(f: unknown): f is GhostFrame {
  return (
    Array.isArray(f) &&
    f.length === 7 &&
    f.every((n) => typeof n === 'number' && Number.isFinite(n))
  )
}

export function loadGhostRecording(trackId: string): GhostRecording | null {
  try {
    const raw = window.localStorage.getItem(`${GHOST_KEY_PREFIX}${trackId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<GhostRecording>
    if (
      parsed.version !== 1 ||
      typeof parsed.trackId !== 'string' ||
      typeof parsed.carId !== 'string' ||
      typeof parsed.totalTime !== 'number' ||
      !Number.isFinite(parsed.totalTime) ||
      !Array.isArray(parsed.frames) ||
      parsed.frames.length < 2 ||
      !parsed.frames.every(isValidGhostFrame)
    ) {
      return null
    }
    return {
      version: 1,
      trackId: parsed.trackId,
      carId: parsed.carId,
      racerName:
        typeof parsed.racerName === 'string'
          ? sanitizeRacerName(parsed.racerName)
          : 'DRIVER',
      totalTime: parsed.totalTime,
      frames: parsed.frames,
    }
  } catch {
    return null
  }
}

export function saveGhostRecordingIfBest(recording: GhostRecording): boolean {
  try {
    const existing = loadGhostRecording(recording.trackId)
    if (existing && existing.totalTime <= recording.totalTime) {
      return false
    }
    window.localStorage.setItem(
      `${GHOST_KEY_PREFIX}${recording.trackId}`,
      JSON.stringify(recording),
    )
    return true
  } catch {
    return false
  }
}

export function getBetterMedal(a: MedalTier | undefined, b: MedalTier): MedalTier {
  if (!a) return b
  return MEDAL_RANK[a] >= MEDAL_RANK[b] ? a : b
}

export function getMedalBonus(medal: MedalTier): number {
  switch (medal) {
    case 'GOLD':
      return 50
    case 'SILVER':
      return 30
    case 'BRONZE':
      return 15
    case 'NONE':
    default:
      return 10
  }
}

export function computeMedalTier(
  timeSeconds: number,
  medals: { gold: number; silver: number; bronze: number },
): MedalTier {
  if (timeSeconds < medals.gold) return 'GOLD'
  if (timeSeconds < medals.silver) return 'SILVER'
  if (timeSeconds < medals.bronze) return 'BRONZE'
  return 'NONE'
}
