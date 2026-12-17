import type {
  DailyMissionMetric,
  DailyMissionsRecord,
  DailyMissionState,
  DailyRewardType,
  PaintId,
  SaveData,
} from '../types/game'

export const DAILY_CHEST_BONUS = 100

export interface DailyStreakReward {
  day: number
  type: DailyRewardType
  coins?: number
  paintId?: PaintId
  shortLabel: string
  fullLabel: string
}

export const DAILY_STREAK_REWARDS: ReadonlyArray<DailyStreakReward> = [
  {
    day: 1,
    type: 'coins',
    coins: 50,
    shortLabel: '+50',
    fullLabel: '+50 COINS',
  },
  {
    day: 2,
    type: 'coins',
    coins: 120,
    shortLabel: '+120',
    fullLabel: '+120 COINS',
  },
  {
    day: 3,
    type: 'paint',
    paintId: 'sunset-metallic',
    shortLabel: 'SUNSET',
    fullLabel: 'SUNSET METALLIC PAINT',
  },
  {
    day: 4,
    type: 'coins',
    coins: 200,
    shortLabel: '+200',
    fullLabel: '+200 COINS',
  },
  {
    day: 5,
    type: 'paint',
    paintId: 'glacier-chrome',
    shortLabel: 'GLACIER',
    fullLabel: 'GLACIER CHROME PAINT',
  },
  {
    day: 6,
    type: 'coins',
    coins: 350,
    shortLabel: '+350',
    fullLabel: '+350 COINS',
  },
  {
    day: 7,
    type: 'proSpec',
    shortLabel: 'PRO SPEC',
    fullLabel: 'APEX PRO SPEC (+5%)',
  },
]

interface MissionTemplate {
  id: DailyMissionMetric
  label: string
  target: number
  rewardCoins: number
}

export const MISSION_POOL: ReadonlyArray<MissionTemplate> = [
  { id: 'drift_score', label: 'Bank 3,500 Drift Points', target: 3500, rewardCoins: 50 },
  { id: 'smash_props', label: 'Smash 12 Road Props', target: 12, rewardCoins: 45 },
  { id: 'boost_pads', label: 'Hit 8 Turbo Boost Pads', target: 8, rewardCoins: 45 },
  { id: 'win_races', label: 'Win 2 AI Races (1st Place)', target: 2, rewardCoins: 60 },
  { id: 'combo_4x', label: 'Reach a x4 Drift Multiplier', target: 1, rewardCoins: 50 },
  {
    id: 'endless_cps',
    label: 'Clear 6 Checkpoints in Endless',
    target: 6,
    rewardCoins: 60,
  },
  { id: 'finish_races', label: 'Complete 3 Races (Any Track)', target: 3, rewardCoins: 45 },
  { id: 'overtake_ai', label: 'Overtake 6 AI Rivals', target: 6, rewardCoins: 50 },
]

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function diffCalendarDays(earlierKey: string, laterKey: string): number {
  const eParts = earlierKey.split('-').map((n) => Number.parseInt(n, 10))
  const lParts = laterKey.split('-').map((n) => Number.parseInt(n, 10))
  if (
    eParts.length !== 3 ||
    lParts.length !== 3 ||
    eParts.some((n) => !Number.isFinite(n)) ||
    lParts.some((n) => !Number.isFinite(n))
  ) {
    return 999
  }
  const eUtc = Date.UTC(eParts[0], eParts[1] - 1, eParts[2])
  const lUtc = Date.UTC(lParts[0], lParts[1] - 1, lParts[2])
  return Math.round((lUtc - eUtc) / 86_400_000)
}

export function getDailyRewardForDay(day: number): DailyStreakReward {
  const clamped = Math.max(1, Math.min(7, Math.floor(day)))
  return DAILY_STREAK_REWARDS[clamped - 1] ?? DAILY_STREAK_REWARDS[0]
}

export function getNextDailyRewardTeaser(currentDay: number): DailyStreakReward {
  const nextDay = currentDay >= 7 ? 1 : currentDay + 1
  return getDailyRewardForDay(nextDay)
}

function hashDateSeed(dateKey: string): number {
  let h = 2166136261
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function generateDailyMissions(dateKey: string): DailyMissionsRecord {
  const indices = MISSION_POOL.map((_, idx) => idx)
  let seed = hashDateSeed(dateKey)
  for (let i = indices.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = seed % (i + 1)
    const tmp = indices[i]
    indices[i] = indices[j]
    indices[j] = tmp
  }

  const missions: DailyMissionState[] = indices.slice(0, 3).map((idx) => {
    const tpl = MISSION_POOL[idx]
    return {
      id: tpl.id,
      label: tpl.label,
      target: tpl.target,
      rewardCoins: tpl.rewardCoins,
      progress: 0,
      claimed: false,
    }
  })

  return {
    date: dateKey,
    missions,
    chestClaimed: false,
  }
}

export function normalizeDailyMissions(
  raw: unknown,
  fallbackDate: string,
): DailyMissionsRecord {
  if (!raw || typeof raw !== 'object') {
    return generateDailyMissions(fallbackDate)
  }
  const rec = raw as Partial<DailyMissionsRecord>
  if (typeof rec.date !== 'string' || !Array.isArray(rec.missions) || rec.missions.length !== 3) {
    return generateDailyMissions(fallbackDate)
  }

  const validMissions: DailyMissionState[] = []
  for (const item of rec.missions) {
    if (!item || typeof item !== 'object') {
      return generateDailyMissions(fallbackDate)
    }
    const tpl = MISSION_POOL.find((t) => t.id === item.id)
    if (!tpl) {
      return generateDailyMissions(fallbackDate)
    }
    const prog =
      typeof item.progress === 'number' && Number.isFinite(item.progress)
        ? Math.max(0, Math.min(tpl.target, Math.floor(item.progress)))
        : 0
    validMissions.push({
      id: tpl.id,
      label: tpl.label,
      target: tpl.target,
      rewardCoins: tpl.rewardCoins,
      progress: prog,
      claimed: Boolean(item.claimed),
    })
  }

  return {
    date: rec.date,
    missions: validMissions,
    chestClaimed: Boolean(rec.chestClaimed),
  }
}

export function syncDailyState(
  save: SaveData,
  todayKey = getLocalDateKey(),
): SaveData {
  let nextStreak = save.dailyStreak
  let nextClaimedToday = save.claimedToday
  let nextLastLogin = save.lastLoginDate
  let nextMissions = save.dailyMissions

  if (!save.lastLoginDate) {
    nextStreak = 1
    nextClaimedToday = false
    nextLastLogin = todayKey
  } else if (save.lastLoginDate !== todayKey) {
    const diff = diffCalendarDays(save.lastLoginDate, todayKey)
    if (diff === 1) {
      nextStreak = save.dailyStreak >= 7 ? 1 : save.dailyStreak + 1
    } else if (diff > 1) {
      nextStreak = 1
    }
    nextClaimedToday = false
    nextLastLogin = todayKey
  }

  if (nextMissions.date !== todayKey) {
    nextMissions = generateDailyMissions(todayKey)
  }

  if (
    nextStreak === save.dailyStreak &&
    nextClaimedToday === save.claimedToday &&
    nextLastLogin === save.lastLoginDate &&
    nextMissions === save.dailyMissions
  ) {
    return save
  }

  return {
    ...save,
    dailyStreak: nextStreak,
    claimedToday: nextClaimedToday,
    lastLoginDate: nextLastLogin,
    dailyMissions: nextMissions,
  }
}

export interface RunMissionStats {
  isEndless: boolean
  isMultiplayer: boolean
  driftScoreBanked: number
  propsSmashed: number
  boostPadsHit: number
  wonAiRace: boolean
  maxComboMultiplier: number
  endlessCheckpointsCleared: number
  overtakesCount: number
}

export function applyRunProgressToMissions(
  record: DailyMissionsRecord,
  stats: RunMissionStats,
  todayKey = getLocalDateKey(),
): {
  nextRecord: DailyMissionsRecord
  advancedIds: DailyMissionMetric[]
  newlyCompletedIds: DailyMissionMetric[]
} {
  const base =
    record.date === todayKey ? record : generateDailyMissions(todayKey)
  const advancedIds: DailyMissionMetric[] = []
  const newlyCompletedIds: DailyMissionMetric[] = []

  const nextMissions = base.missions.map((m) => {
    let delta = 0
    switch (m.id) {
      case 'drift_score':
        delta = stats.driftScoreBanked
        break
      case 'smash_props':
        delta = stats.propsSmashed
        break
      case 'boost_pads':
        delta = stats.boostPadsHit
        break
      case 'win_races':
        delta = stats.wonAiRace ? 1 : 0
        break
      case 'combo_4x':
        delta = stats.maxComboMultiplier >= 4 ? 1 : 0
        break
      case 'endless_cps':
        delta = stats.isEndless ? stats.endlessCheckpointsCleared : 0
        break
      case 'finish_races':
        delta = stats.isEndless ? 0 : 1
        break
      case 'overtake_ai':
        delta = stats.overtakesCount
        break
    }

    if (delta <= 0 || m.progress >= m.target) {
      return m
    }

    const nextProgress = Math.min(m.target, m.progress + Math.floor(delta))
    if (nextProgress > m.progress) {
      advancedIds.push(m.id)
      if (nextProgress >= m.target && m.progress < m.target) {
        newlyCompletedIds.push(m.id)
      }
      return { ...m, progress: nextProgress }
    }
    return m
  })

  return {
    nextRecord: {
      ...base,
      missions: nextMissions,
    },
    advancedIds,
    newlyCompletedIds,
  }
}

export function getCompletedMissionCount(record: DailyMissionsRecord): number {
  let count = 0
  for (const m of record.missions) {
    if (m.progress >= m.target) count++
  }
  return count
}

export function isDailyChestReady(record: DailyMissionsRecord): boolean {
  return (
    !record.chestClaimed &&
    record.missions.length > 0 &&
    record.missions.every((m) => m.progress >= m.target)
  )
}

export function applyDailyStreakClaim(save: SaveData): {
  nextSave: SaveData
  reward: DailyStreakReward | null
} {
  const synced = syncDailyState(save)
  if (synced.claimedToday) {
    return { nextSave: synced, reward: null }
  }
  const reward = getDailyRewardForDay(synced.dailyStreak)
  let nextCoins = synced.totalCoins
  const nextPaints = new Set<PaintId>(synced.unlockedPaints)
  let nextEquippedPaint = synced.equippedPaint
  let nextProSpecUnlocked = synced.proSpecUnlocked
  let nextUseProSpec = synced.useProSpec

  if (reward.type === 'coins' && reward.coins) {
    nextCoins += reward.coins
  } else if (reward.type === 'paint' && reward.paintId) {
    nextPaints.add(reward.paintId)
    nextEquippedPaint = reward.paintId
  } else if (reward.type === 'proSpec') {
    nextProSpecUnlocked = true
    nextUseProSpec = true
  }

  return {
    reward,
    nextSave: {
      ...synced,
      totalCoins: nextCoins,
      claimedToday: true,
      unlockedPaints: Array.from(nextPaints),
      equippedPaint: nextEquippedPaint,
      useGoldFinish: nextEquippedPaint === 'apex-gold',
      proSpecUnlocked: nextProSpecUnlocked,
      useProSpec: nextUseProSpec,
    },
  }
}
