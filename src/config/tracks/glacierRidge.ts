import type { TrackControlPoint, TrackDefinition, TrackSectionDef } from '../../types/game'

/**
 * Track 4: Glacier Ridge (ICE)
 * Wide glassy alpine ice bends built for huge drift-combo chains
 * across a snow-covered mountain valley with 2 icy ramp gaps.
 */
const SECTIONS: ReadonlyArray<TrackSectionDef> = [
  {
    sampleCount: 165,
    endsWithJumpRamp: true,
    controlPoints: [
      { x: 0, y: 13.0, z: 0, width: 19.0 },
      { x: 0, y: 13.0, z: -56, width: 19.0 },
      { x: 36, y: 13.0, z: -118, width: 19.0 },
      { x: 46, y: 13.0, z: -180, width: 19.0 },
      { x: -10, y: 13.0, z: -236, width: 19.0 },
      { x: -58, y: 13.0, z: -288, width: 19.0 },
      { x: -58, y: 13.0, z: -336, width: 19.0 },
      { x: -58, y: 15.3, z: -362, width: 19.0 },
    ],
  },
  {
    sampleCount: 165,
    endsWithJumpRamp: true,
    controlPoints: [
      { x: -58, y: 13.8, z: -379, width: 19.0 },
      { x: -58, y: 13.2, z: -438, width: 19.0 },
      { x: -16, y: 13.2, z: -498, width: 19.0 },
      { x: 56, y: 13.2, z: -532, width: 19.0 },
      { x: 112, y: 13.2, z: -576, width: 19.0 },
      { x: 118, y: 13.2, z: -636, width: 19.0 },
      { x: 118, y: 15.5, z: -662, width: 19.0 },
    ],
  },
  {
    sampleCount: 145,
    endsWithJumpRamp: false,
    controlPoints: [
      { x: 118, y: 14.0, z: -679, width: 19.0 },
      { x: 118, y: 13.2, z: -740, width: 19.0 },
      { x: 76, y: 13.2, z: -802, width: 19.0 },
      { x: 6, y: 13.2, z: -846, width: 19.0 },
      { x: -16, y: 13.2, z: -904, width: 19.0 },
      { x: -16, y: 13.2, z: -966, width: 19.0 },
    ],
  },
]

const ALL_CONTROL_POINTS: TrackControlPoint[] = SECTIONS.flatMap((s) => s.controlPoints)

export const GLACIER_RIDGE_TRACK: TrackDefinition = {
  id: 'glacier-ridge',
  number: 4,
  name: 'GLACIER RIDGE',
  primarySurface: 'ICE',
  environment: 'GLACIER',
  defaultWidth: 19.0,
  sampleCount: SECTIONS.reduce((acc, s) => acc + s.sampleCount, 0),
  sections: SECTIONS,
  controlPoints: ALL_CONTROL_POINTS,
  boostPads: [
    { startRatio: 0.12, endRatio: 0.15, lateralRatio: -0.44, widthRatio: 0.24 },
    { startRatio: 0.36, endRatio: 0.39 },
    { startRatio: 0.72, endRatio: 0.75 },
    { startRatio: 0.88, endRatio: 0.91, lateralRatio: -0.44, widthRatio: 0.24 },
  ],
  checkpointRatios: [0.015, 0.29, 0.365, 0.64, 0.72],
  noOuterRailRanges: [],
  cones: [
    { ratio: 0.11, lateralRatio: -0.45 },
    { ratio: 0.18, lateralRatio: 0.5 },
    { ratio: 0.24, lateralRatio: -0.48 },
    { ratio: 0.44, lateralRatio: -0.5 },
    { ratio: 0.51, lateralRatio: 0.52 },
    { ratio: 0.58, lateralRatio: -0.45 },
    { ratio: 0.79, lateralRatio: 0.5 },
    { ratio: 0.84, lateralRatio: -0.52 },
    { ratio: 0.89, lateralRatio: 0.45 },
    { ratio: 0.94, lateralRatio: -0.4 },
  ],
  coins: [
    { ratio: 0.085, lateralRatio: -0.52 },
    { ratio: 0.145, lateralRatio: -0.6 },
    { ratio: 0.21, lateralRatio: 0.55 },
    { ratio: 0.265, lateralRatio: 0.58 },
    { ratio: 0.34, lateralRatio: 0, yOffset: 2.3 },
    { ratio: 0.425, lateralRatio: -0.52 },
    { ratio: 0.485, lateralRatio: -0.6 },
    { ratio: 0.55, lateralRatio: 0.55 },
    { ratio: 0.6, lateralRatio: 0.5 },
    { ratio: 0.692, lateralRatio: 0, yOffset: 2.3 },
    { ratio: 0.775, lateralRatio: 0.52 },
    { ratio: 0.825, lateralRatio: 0.6 },
    { ratio: 0.875, lateralRatio: -0.52 },
    { ratio: 0.915, lateralRatio: -0.45 },
    { ratio: 0.955, lateralRatio: 0 },
  ],
  icePatches: [
    { ratio: 0.19, lateralRatio: 0.2, radiusLength: 9.5, radiusWidth: 4.8 },
    { ratio: 0.47, lateralRatio: -0.25, radiusLength: 10.0, radiusWidth: 5.0 },
    { ratio: 0.56, lateralRatio: 0.22, radiusLength: 9.5, radiusWidth: 4.8 },
    { ratio: 0.82, lateralRatio: 0.2, radiusLength: 10.0, radiusWidth: 5.0 },
  ],
  medalTimes: {
    gold: 38,
    silver: 45,
    bronze: 54,
  },
  driftMasterScore: 3600,
  unlocksAfterTrackId: 'harbor-highway',
  unlockCost: 100,
  skyTop: '#82D4FA',
  skyHorizon: '#EFF8FF',
  fogColor: '#E0F2FE',
  groundColorA: '#E8F4F8',
  groundColorB: '#D6EBF2',
  isWaterGround: false,
}
