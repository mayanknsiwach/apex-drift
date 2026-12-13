import type { CarDefinition, CarId } from '../types/game'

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
      turnMult: 1.0,
      boostChargeMult: 1.0,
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
      turnMult: 1.08,
      boostChargeMult: 1.18,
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
      turnMult: 0.98,
      boostChargeMult: 1.04,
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
      turnMult: 1.04,
      boostChargeMult: 1.06,
      lowGripMitigation: 0.2,
    },
  },
]

export function getCarDefinition(id: CarId): CarDefinition {
  return CARS.find((c) => c.id === id) ?? CARS[0]
}
