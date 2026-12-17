import type {
  CarDefinition,
  CarId,
  CarModifiers,
  CarUpgradeLevels,
  PaintId,
  SaveData,
  UpgradeCategory,
} from '../types/game'

export interface PaintDefinition {
  id: PaintId
  name: string
  swatchBg: string
  unlockSource: string
}

export const PAINT_CATALOG: ReadonlyArray<PaintDefinition> = [
  {
    id: 'stock',
    name: 'FACTORY',
    swatchBg: 'linear-gradient(135deg, #f97316, #fb923c)',
    unlockSource: 'Starter',
  },
  {
    id: 'sunset-metallic',
    name: 'SUNSET METALLIC',
    swatchBg: 'linear-gradient(135deg, #fb7185, #ea580c)',
    unlockSource: 'Day 3 Streak',
  },
  {
    id: 'glacier-chrome',
    name: 'GLACIER CHROME',
    swatchBg: 'linear-gradient(135deg, #f8fafc, #7dd3fc)',
    unlockSource: 'Day 5 Streak',
  },
  {
    id: 'apex-gold',
    name: 'APEX GOLD',
    swatchBg: 'linear-gradient(135deg, #fde047, #f59e0b 60%, #b45309)',
    unlockSource: '15 ★ Mastery',
  },
]

export const MAX_UPGRADE_LEVEL = 4
export const UPGRADE_COSTS: ReadonlyArray<number> = [35, 75, 140, 240]

export function createStockUpgrades(): CarUpgradeLevels {
  return { engine: 0, tires: 0, turbo: 0 }
}

export function createAllStockUpgrades(): Record<CarId, CarUpgradeLevels> {
  return {
    'dune-hauler': createStockUpgrades(),
    'apex-hatch': createStockUpgrades(),
    'solstice-wedge': createStockUpgrades(),
    'ridge-runner': createStockUpgrades(),
  }
}

export const UPGRADE_META: ReadonlyArray<{
  key: UpgradeCategory
  label: string
  bonusDesc: string
}> = [
  { key: 'engine', label: 'ENGINE', bonusDesc: '+3.5% Speed · +5% Accel / lvl' },
  { key: 'tires', label: 'TIRES', bonusDesc: '+4% Drift Grip & Traction / lvl' },
  { key: 'turbo', label: 'TURBO', bonusDesc: '+8% Duration · +10% Charge / lvl' },
]

export function getUpgradeCost(currentLevel: number): number | null {
  if (currentLevel < 0 || currentLevel >= MAX_UPGRADE_LEVEL) return null
  return UPGRADE_COSTS[currentLevel] ?? null
}

export const CARS: ReadonlyArray<CarDefinition> = [
  {
    id: 'dune-hauler',
    name: 'DUNE HAULER',
    tagline: 'Balanced Rally Pickup · Starter',
    price: 0,
    accentColor: '#F97316',
    stats: { speed: 75, drift: 80, boost: 75 },
    modifiers: {
      speedMult: 1.0,
      boostSpeedMult: 1.0,
      accelMult: 1.0,
      turnMult: 1.0,
      tireGripMult: 1.0,
      boostChargeMult: 1.0,
      boostDurationMult: 1.0,
      lowGripMitigation: 0.0,
    },
  },
  {
    id: 'apex-hatch',
    name: 'APEX HATCH',
    tagline: 'Agile Rally Hatch · Rapid Boost Charge',
    price: 120,
    accentColor: '#EF4444',
    stats: { speed: 78, drift: 92, boost: 85 },
    modifiers: {
      speedMult: 1.01,
      boostSpeedMult: 1.02,
      accelMult: 1.0,
      turnMult: 1.08,
      tireGripMult: 1.0,
      boostChargeMult: 1.18,
      boostDurationMult: 1.0,
      lowGripMitigation: 0.0,
    },
  },
  {
    id: 'solstice-wedge',
    name: 'SOLSTICE WEDGE',
    tagline: 'Low-Poly Wedge GT · Top Speed & Turbo',
    price: 260,
    accentColor: '#E05A3A',
    stats: { speed: 94, drift: 82, boost: 92 },
    modifiers: {
      speedMult: 1.07,
      boostSpeedMult: 1.08,
      accelMult: 1.0,
      turnMult: 0.98,
      tireGripMult: 1.0,
      boostChargeMult: 1.04,
      boostDurationMult: 1.0,
      lowGripMitigation: 0.0,
    },
  },
  {
    id: 'ridge-runner',
    name: 'RIDGE RUNNER',
    tagline: 'Baja Open Buggy · +20% Dirt & Ice Grip',
    price: 400,
    accentColor: '#65A30D',
    stats: { speed: 84, drift: 90, boost: 86 },
    modifiers: {
      speedMult: 1.02,
      boostSpeedMult: 1.03,
      accelMult: 1.0,
      turnMult: 1.04,
      tireGripMult: 1.0,
      boostChargeMult: 1.06,
      boostDurationMult: 1.0,
      lowGripMitigation: 0.2,
    },
  },
]

export function getCarDefinition(id: CarId): CarDefinition {
  return CARS.find((c) => c.id === id) ?? CARS[0]
}

export function getEffectiveCarModifiers(
  carId: CarId,
  upgrades: CarUpgradeLevels | undefined,
  isMultiplayer: boolean,
  useProSpec = false,
): CarModifiers {
  const base = getCarDefinition(carId).modifiers
  if (isMultiplayer || !upgrades) {
    return { ...base }
  }
  const eng = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(upgrades.engine)))
  const tir = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(upgrades.tires)))
  const tur = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(upgrades.turbo)))
  const proMult = useProSpec ? 1.05 : 1.0

  return {
    speedMult: base.speedMult * (1 + eng * 0.035) * proMult,
    boostSpeedMult: base.boostSpeedMult,
    accelMult: base.accelMult * (1 + eng * 0.05) * proMult,
    turnMult: base.turnMult,
    tireGripMult: base.tireGripMult * (1 + tir * 0.04),
    boostChargeMult: base.boostChargeMult * (1 + tur * 0.1) * proMult,
    boostDurationMult: base.boostDurationMult * (1 + tur * 0.08),
    lowGripMitigation: base.lowGripMitigation,
  }
}

export function canAffordAnyUpgradeOrCar(save: SaveData): boolean {
  const carUpgrades = save.upgrades[save.selectedCarId] ?? createStockUpgrades()
  for (const meta of UPGRADE_META) {
    const cost = getUpgradeCost(carUpgrades[meta.key])
    if (cost !== null && save.totalCoins >= cost) {
      return true
    }
  }
  for (const car of CARS) {
    if (!save.unlockedCarIds.includes(car.id) && save.totalCoins >= car.price) {
      return true
    }
  }
  return false
}

export function getMinCoinShortfallForGarageAction(
  save: SaveData,
  carId: CarId,
): number | null {
  const car = getCarDefinition(carId)
  if (!save.unlockedCarIds.includes(car.id)) {
    const missing = car.price - save.totalCoins
    return missing > 0 ? missing : null
  }
  const carUpgrades = save.upgrades[car.id] ?? createStockUpgrades()
  let bestShortfall: number | null = null
  for (const meta of UPGRADE_META) {
    const cost = getUpgradeCost(carUpgrades[meta.key])
    if (cost !== null) {
      const missing = cost - save.totalCoins
      if (missing > 0 && (bestShortfall === null || missing < bestShortfall)) {
        bestShortfall = missing
      }
    }
  }
  return bestShortfall
}
