import type { TrackControlPoint, TrackDefinition, TrackSectionDef } from '../../types/game'

/**
 * Track 5: Sky Arch Gauntlet (MIXED)
 * Grand Finale transitioning across all 4 surfaces:
 * Limestone launch -> Red Dirt switchbacks -> Asphalt boost bridge -> Alpine Ice mega jump.
 */
const SECTIONS: ReadonlyArray<TrackSectionDef> = [
  // Section 1: Limestone launch -> Red Dirt switchbacks -> Jump Ramp 1
  {
    sampleCount: 190,
    endsWithJumpRamp: true,
    controlPoints: [
      { x: 0, y: 13.0, z: 0, width: 18.5 },
      { x: 0, y: 13.0, z: -56, width: 18.5 },
      { x: -34, y: 13.0, z: -114, width: 19.0 },
      { x: -42, y: 13.0, z: -176, width: 19.0 },
      { x: 18, y: 13.0, z: -234, width: 19.0 },
      { x: 64, y: 13.0, z: -292, width: 19.0 },
      { x: 24, y: 13.0, z: -356, width: 19.0 },
      { x: -16, y: 13.0, z: -412, width: 18.5 },
      { x: -16, y: 15.3, z: -440, width: 18.5 },
    ],
  },
  // Gap 1 (z = -440 -> -458) -> Section 2: Asphalt boost bridge & sweep -> Jump Ramp 2
  {
    sampleCount: 170,
    endsWithJumpRamp: true,
    controlPoints: [
      { x: -16, y: 13.8, z: -458, width: 18.5 },
      { x: -16, y: 13.0, z: -530, width: 18.5 },
      { x: -16, y: 13.0, z: -600, width: 18.5 },
      { x: -64, y: 13.0, z: -664, width: 19.0 },
      { x: -124, y: 13.0, z: -708, width: 19.0 },
      { x: -136, y: 13.0, z: -770, width: 19.0 },
      { x: -136, y: 15.5, z: -798, width: 19.0 },
    ],
  },
  // Gap 2 (z = -798 -> -817) -> Section 3: Alpine Ice final hairpin & Finish Gantry
  {
    sampleCount: 145,
    endsWithJumpRamp: false,
    controlPoints: [
      { x: -136, y: 13.8, z: -817, width: 19.0 },
      { x: -136, y: 13.2, z: -878, width: 19.0 },
      { x: -86, y: 13.2, z: -940, width: 19.0 },
      { x: -18, y: 13.2, z: -978, width: 19.0 },
      { x: 14, y: 13.2, z: -1034, width: 18.5 },
      { x: 14, y: 13.2, z: -1096, width: 18.5 },
    ],
  },
]

const ALL_CONTROL_POINTS: TrackControlPoint[] = SECTIONS.flatMap((s) => s.controlPoints)

export const SKY_ARCH_GAUNTLET_TRACK: TrackDefinition = {
  id: 'sky-arch-gauntlet',
  number: 5,
  name: 'SKY ARCH GAUNTLET',
  primarySurface: 'LIMESTONE',
  isMixedSurface: true,
  environment: 'MIXED',
  surfaceOverrides: [
    { startRatio: 0.0, endRatio: 0.18, surface: 'LIMESTONE' },
    { startRatio: 0.18, endRatio: 0.38, surface: 'ASPHALT' },
    { startRatio: 0.38, endRatio: 0.68, surface: 'ICE' },
    { startRatio: 0.68, endRatio: 0.88, surface: 'DIRT' },
    { startRatio: 0.88, endRatio: 1.0, surface: 'LIMESTONE' },
  ],
  defaultWidth: 18.5,
  sampleCount: SECTIONS.reduce((acc, s) => acc + s.sampleCount, 0),
  sections: SECTIONS,
  controlPoints: ALL_CONTROL_POINTS,
  boostPads: [
    { startRatio: 0.14, endRatio: 0.17, lateralRatio: 0.42, widthRatio: 0.24 },
    { startRatio: 0.42, endRatio: 0.45 },
    { startRatio: 0.485, endRatio: 0.515 },
    { startRatio: 0.745, endRatio: 0.775 },
    { startRatio: 0.9, endRatio: 0.93 },
  ],
  checkpointRatios: [0.015, 0.2, 0.34, 0.41, 0.67, 0.74],
  noOuterRailRanges: [],
  cones: [
    { ratio: 0.1, lateralRatio: -0.45 },
    { ratio: 0.17, lateralRatio: 0.5 },
    { ratio: 0.25, lateralRatio: -0.5 },
    { ratio: 0.31, lateralRatio: 0.48 },
    { ratio: 0.56, lateralRatio: 0.5 },
    { ratio: 0.62, lateralRatio: -0.52 },
    { ratio: 0.81, lateralRatio: -0.48 },
    { ratio: 0.86, lateralRatio: 0.52 },
    { ratio: 0.91, lateralRatio: -0.48 },
    { ratio: 0.95, lateralRatio: 0.4 },
  ],
  coins: [
    { ratio: 0.08, lateralRatio: 0.52 },
    { ratio: 0.13, lateralRatio: 0.58 },
    { ratio: 0.22, lateralRatio: -0.55 },
    { ratio: 0.28, lateralRatio: -0.58 },
    { ratio: 0.376, lateralRatio: 0, yOffset: 2.3 },
    { ratio: 0.44, lateralRatio: 0.4 },
    { ratio: 0.5, lateralRatio: -0.4 },
    { ratio: 0.57, lateralRatio: 0.55 },
    { ratio: 0.61, lateralRatio: 0.6 },
    { ratio: 0.718, lateralRatio: 0, yOffset: 2.3 },
    { ratio: 0.79, lateralRatio: -0.52 },
    { ratio: 0.84, lateralRatio: -0.6 },
    { ratio: 0.885, lateralRatio: 0.52 },
    { ratio: 0.92, lateralRatio: 0.48 },
    { ratio: 0.955, lateralRatio: 0 },
    { ratio: 0.975, lateralRatio: 0 },
  ],
  icePatches: [
    { ratio: 0.46, lateralRatio: -0.22, radiusLength: 9.5, radiusWidth: 4.6 },
    { ratio: 0.57, lateralRatio: 0.24, radiusLength: 10.0, radiusWidth: 4.8 },
    { ratio: 0.63, lateralRatio: -0.2, radiusLength: 9.0, radiusWidth: 4.5 },
  ],
  medalTimes: {
    gold: 44,
    silver: 52,
    bronze: 62,
  },
  driftMasterScore: 4200,
  unlocksAfterTrackId: 'glacier-ridge',
  unlockCost: 350,
  skyTop: '#7DD3FC',
  skyHorizon: '#E0F2FE',
  fogColor: '#CBEFFC',
  groundColorA: '#0EA5B7',
  groundColorB: '#14B8C4',
  isWaterGround: true,
}
