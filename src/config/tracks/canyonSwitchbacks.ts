import type { TrackControlPoint, TrackDefinition, TrackSectionDef } from '../../types/game'

/**
 * Track 2: Canyon Switchbacks (DIRT)
 * Wide packed terracotta-dirt rally road with sweeping canyon switchbacks
 * and 1 dramatic red-rock gorge jump gap.
 */
const SECTIONS: ReadonlyArray<TrackSectionDef> = [
  {
    sampleCount: 240,
    endsWithJumpRamp: true,
    controlPoints: [
      { x: 0, y: 14.0, z: 0, width: 18.5 },
      { x: 0, y: 14.0, z: -56, width: 18.5 },
      { x: 38, y: 14.0, z: -116, width: 19.0 },
      { x: 64, y: 14.0, z: -178, width: 19.0 },
      { x: 16, y: 14.0, z: -234, width: 19.0 },
      { x: -58, y: 14.0, z: -268, width: 19.0 },
      { x: -116, y: 14.0, z: -316, width: 19.0 },
      { x: -96, y: 14.0, z: -380, width: 19.0 },
      { x: -32, y: 14.0, z: -424, width: 18.5 },
      { x: -12, y: 14.0, z: -480, width: 18.5 },
      { x: -12, y: 16.4, z: -508, width: 18.5 },
    ],
  },
  // 18-unit canyon gorge jump gap (z = -508 -> -526)
  {
    sampleCount: 210,
    endsWithJumpRamp: false,
    controlPoints: [
      { x: -12, y: 14.8, z: -526, width: 18.5 },
      { x: -12, y: 14.0, z: -592, width: 18.5 },
      { x: -56, y: 14.0, z: -652, width: 19.0 },
      { x: -120, y: 14.0, z: -692, width: 19.0 },
      { x: -116, y: 14.0, z: -758, width: 19.0 },
      { x: -52, y: 14.0, z: -808, width: 19.0 },
      { x: 4, y: 14.0, z: -862, width: 18.5 },
      { x: 4, y: 14.0, z: -928, width: 18.5 },
    ],
  },
]

const ALL_CONTROL_POINTS: TrackControlPoint[] = SECTIONS.flatMap((s) => s.controlPoints)

export const CANYON_SWITCHBACKS_TRACK: TrackDefinition = {
  id: 'canyon-switchbacks',
  number: 2,
  name: 'CANYON SWITCHBACKS',
  primarySurface: 'DIRT',
  environment: 'CANYON',
  defaultWidth: 18.5,
  sampleCount: SECTIONS.reduce((acc, s) => acc + s.sampleCount, 0),
  sections: SECTIONS,
  controlPoints: ALL_CONTROL_POINTS,
  boostPads: [
    { startRatio: 0.085, endRatio: 0.115, lateralRatio: 0.42, widthRatio: 0.24 },
    { startRatio: 0.44, endRatio: 0.47 },
    { startRatio: 0.565, endRatio: 0.595 },
    { startRatio: 0.835, endRatio: 0.865, lateralRatio: -0.42, widthRatio: 0.24 },
  ],
  checkpointRatios: [0.015, 0.25, 0.47, 0.57, 0.78],
  noOuterRailRanges: [],
  cones: [
    { ratio: 0.12, lateralRatio: -0.48 },
    { ratio: 0.19, lateralRatio: 0.5 },
    { ratio: 0.27, lateralRatio: -0.5 },
    { ratio: 0.34, lateralRatio: 0.55 },
    { ratio: 0.41, lateralRatio: -0.45 },
    { ratio: 0.63, lateralRatio: 0.5 },
    { ratio: 0.7, lateralRatio: -0.55 },
    { ratio: 0.77, lateralRatio: 0.48 },
    { ratio: 0.85, lateralRatio: -0.5 },
    { ratio: 0.91, lateralRatio: 0.45 },
  ],
  coins: [
    { ratio: 0.09, lateralRatio: -0.55 },
    { ratio: 0.155, lateralRatio: -0.6 },
    { ratio: 0.22, lateralRatio: 0.55 },
    { ratio: 0.29, lateralRatio: 0.6 },
    { ratio: 0.365, lateralRatio: -0.55 },
    { ratio: 0.425, lateralRatio: 0.45 },
    { ratio: 0.525, lateralRatio: 0, yOffset: 2.3 },
    { ratio: 0.62, lateralRatio: 0.55 },
    { ratio: 0.68, lateralRatio: 0.6 },
    { ratio: 0.745, lateralRatio: -0.55 },
    { ratio: 0.805, lateralRatio: -0.6 },
    { ratio: 0.865, lateralRatio: 0.55 },
    { ratio: 0.905, lateralRatio: 0.5 },
    { ratio: 0.945, lateralRatio: 0 },
  ],
  medalTimes: {
    gold: 36,
    silver: 42,
    bronze: 50,
  },
  driftMasterScore: 2800,
  unlockedByDefault: false,
  unlocksAfterTrackId: 'coastal-viaduct',
  unlockCost: 100,
  skyTop: '#7CC4F5',
  skyHorizon: '#FEF3C7',
  fogColor: '#FDE8CC',
  groundColorA: '#C26D3D',
  groundColorB: '#B55E32',
  isWaterGround: false,
}
