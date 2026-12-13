import type {
  CarId,
  GhostFrame,
  GhostRecording,
  HandlingMode,
  MedalTier,
  SaveData,
} from '../types/game'

const SAVE_KEY = 'apex_drift_save_v1'
const GHOST_KEY_PREFIX = 'apex_drift_ghost_'

const DEFAULT_UNLOCKED_TRACKS = ['coastal-viaduct', 'canyon-switchbacks']
const DEFAULT_UNLOCKED_CARS: CarId[] = ['dune-hauler']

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

export function createDefaultSave(): SaveData {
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
  }
}

export function loadSaveData(): SaveData {
  const defaults = createDefaultSave()
  try {
    const raw = window.localStorage.getItem(SAVE_KEY)
    if (!raw) return defaults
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

    return {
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
    }
  } catch {
    return defaults
  }
}

export function writeSaveData(save: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save))
  } catch {
    // Ignore storage quota / sandbox errors
  }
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
