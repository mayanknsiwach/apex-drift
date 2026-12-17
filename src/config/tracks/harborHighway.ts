import type { TrackControlPoint, TrackDefinition, TrackSectionDef } from '../../types/game'

/**
 * Track 3: Harbor Highway (ASPHALT)
 * Snappy sunlit Mediterranean harbor tarmac with fast sweeping chicanes,
 * boost-pad straightaways, and 2 high-speed water jump ramps.
 */
const SECTIONS: ReadonlyArray<TrackSectionDef> = [
  {
    sampleCount: 155,
    endsWithJumpRamp: true,
    controlPoints: [
      { x: 0, y: 12.0, z: 0, width: 18.5 },
      { x: 0, y: 12.0, z: -64, width: 18.5 },
      { x: -34, y: 12.0, z: -128, width: 18.5 },
      { x: 18, y: 12.0, z: -190, width: 18.5 },
      { x: 54, y: 12.0, z: -254, width: 18.5 },
      { x: 54, y: 12.0, z: -312, width: 18.5 },
      { x: 54, y: 14.3, z: -340, width: 18.5 },
    ],
  },
  {
    sampleCount: 165,
    endsWithJumpRamp: true,
    controlPoints: [
      { x: 54, y: 12.8, z: -358, width: 18.5 },
      { x: 54, y: 12.4, z: -424, width: 18.5 },
      { x: 10, y: 12.4, z: -482, width: 18.5 },
      { x: -64, y: 12.4, z: -514, width: 18.5 },
      { x: -102, y: 12.4, z: -572, width: 18.5 },
      { x: -102, y: 12.4, z: -632, width: 18.5 },
      { x: -102, y: 14.7, z: -660, width: 18.5 },
    ],
  },
  {
    sampleCount: 145,
    endsWithJumpRamp: false,
    controlPoints: [
      { x: -102, y: 13.2, z: -678, width: 18.5 },
      { x: -102, y: 12.4, z: -744, width: 18.5 },
      { x: -58, y: 12.4, z: -806, width: 18.5 },
      { x: 8, y: 12.4, z: -854, width: 18.5 },
      { x: 16, y: 12.4, z: -916, width: 18.5 },
      { x: 16, y: 12.4, z: -976, width: 18.5 },
    ],
  },
]

const ALL_CONTROL_POINTS: TrackControlPoint[] = SECTIONS.flatMap((s) => s.controlPoints)

export const HARBOR_HIGHWAY_TRACK: TrackDefinition = {
  id: 'harbor-highway',
  number: 3,
  name: 'HARBOR HIGHWAY',
  primarySurface: 'ASPHALT',
  environment: 'HARBOR',
  defaultWidth: 18.5,
  sampleCount: SECTIONS.reduce((acc, s) => acc + s.sampleCount, 0),
  sections: SECTIONS,
  controlPoints: ALL_CONTROL_POINTS,
  boostPads: [
    { startRatio: 0.04, endRatio: 0.07 },
    { startRatio: 0.21, endRatio: 0.24, lateralRatio: -0.44, widthRatio: 0.24 },
    { startRatio: 0.355, endRatio: 0.385 },
    { startRatio: 0.715, endRatio: 0.745 },
    { startRatio: 0.85, endRatio: 0.88, lateralRatio: 0.44, widthRatio: 0.24 },
  ],
  checkpointRatios: [0.015, 0.275, 0.355, 0.635, 0.715],
  noOuterRailRanges: [],
  cones: [
    { ratio: 0.12, lateralRatio: 0.45 },
    { ratio: 0.19, lateralRatio: -0.5 },
    { ratio: 0.25, lateralRatio: 0.45 },
    { ratio: 0.44, lateralRatio: 0.48 },
    { ratio: 0.51, lateralRatio: -0.5 },
    { ratio: 0.57, lateralRatio: 0.45 },
    { ratio: 0.79, lateralRatio: -0.5 },
    { ratio: 0.84, lateralRatio: 0.5 },
    { ratio: 0.89, lateralRatio: -0.45 },
    { ratio: 0.93, lateralRatio: 0.4 },
  ],
  coins: [
    { ratio: 0.1, lateralRatio: 0.55 },
    { ratio: 0.155, lateralRatio: -0.55 },
    { ratio: 0.22, lateralRatio: -0.58 },
    { ratio: 0.326, lateralRatio: 0, yOffset: 2.3 },
    { ratio: 0.42, lateralRatio: 0.52 },
    { ratio: 0.48, lateralRatio: 0.58 },
    { ratio: 0.54, lateralRatio: -0.56 },
    { ratio: 0.59, lateralRatio: -0.48 },
    { ratio: 0.685, lateralRatio: 0, yOffset: 2.3 },
    { ratio: 0.77, lateralRatio: -0.5 },
    { ratio: 0.82, lateralRatio: -0.58 },
    { ratio: 0.87, lateralRatio: 0.52 },
    { ratio: 0.91, lateralRatio: 0.5 },
    { ratio: 0.945, lateralRatio: 0 },
  ],
  medalTimes: {
    gold: 34,
    silver: 40,
    bronze: 48,
  },
  driftMasterScore: 3200,
  unlocksAfterTrackId: 'canyon-switchbacks',
  unlockCost: 180,
  skyTop: '#6BC2FA',
  skyHorizon: '#E0F2FE',
  fogColor: '#CBEFFC',
  groundColorA: '#0B7A8F',
  groundColorB: '#1091A6',
  isWaterGround: true,
}
