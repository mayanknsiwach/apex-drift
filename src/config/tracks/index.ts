import type { TrackDefinition } from '../../types/game'
import { CANYON_SWITCHBACKS_TRACK } from './canyonSwitchbacks'
import { COASTAL_VIADUCT_TRACK } from './coastalViaduct'
import { GLACIER_RIDGE_TRACK } from './glacierRidge'
import { HARBOR_HIGHWAY_TRACK } from './harborHighway'
import { SKY_ARCH_GAUNTLET_TRACK } from './skyArchGauntlet'

export {
  CANYON_SWITCHBACKS_TRACK,
  COASTAL_VIADUCT_TRACK,
  GLACIER_RIDGE_TRACK,
  HARBOR_HIGHWAY_TRACK,
  SKY_ARCH_GAUNTLET_TRACK,
}

export const TRACKS: ReadonlyArray<TrackDefinition> = [
  COASTAL_VIADUCT_TRACK,
  CANYON_SWITCHBACKS_TRACK,
  HARBOR_HIGHWAY_TRACK,
  GLACIER_RIDGE_TRACK,
  SKY_ARCH_GAUNTLET_TRACK,
]

export function getTrackById(id: string): TrackDefinition {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0]
}
