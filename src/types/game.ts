import type * as THREE from 'three'

export type HandlingMode = 'ARCADE' | 'PRO'

export type SinglePlayerMode = 'RACE' | 'ENDLESS' | 'TIME_TRIAL'

export type PaintId = 'stock' | 'sunset-metallic' | 'glacier-chrome' | 'apex-gold'

export type DailyRewardType = 'coins' | 'paint' | 'proSpec'

export type DailyMissionMetric =
  | 'drift_score'
  | 'smash_props'
  | 'boost_pads'
  | 'win_races'
  | 'combo_4x'
  | 'endless_cps'
  | 'finish_races'
  | 'overtake_ai'

export interface DailyMissionState {
  id: DailyMissionMetric
  label: string
  target: number
  rewardCoins: number
  progress: number
  claimed: boolean
}

export interface DailyMissionsRecord {
  date: string
  missions: DailyMissionState[]
  chestClaimed: boolean
}

export interface EndlessTelemetry {
  active: boolean
  timeRemaining: number
  checkpointsCleared: number
  bestScore: number
  bestCheckpoints: number
  loopNumber: number
}

export type PropKind = 'CONE' | 'BARRIER' | 'CRATE' | 'BARREL' | 'ICE_CRYSTAL'

export type SurfaceType = 'LIMESTONE' | 'DIRT' | 'ASPHALT' | 'ICE'

export type TrackEnvironment = 'COASTAL' | 'CANYON' | 'HARBOR' | 'GLACIER' | 'MIXED'

export type CarId = 'dune-hauler' | 'apex-hatch' | 'solstice-wedge' | 'ridge-runner'

export type UpgradeCategory = 'engine' | 'tires' | 'turbo'

export interface CarUpgradeLevels {
  engine: number
  tires: number
  turbo: number
}

export interface TrackStarsEntry {
  winner: boolean
  driftMaster: boolean
  goldTime: boolean
}

export type TrackStarKey = keyof TrackStarsEntry

export type MedalTier = 'NONE' | 'BRONZE' | 'SILVER' | 'GOLD'

export type RunPhase = 'TITLE' | 'GARAGE' | 'RACING' | 'FINISHED'

export type RoomStatus = 'LOBBY' | 'COUNTDOWN' | 'RACING' | 'FINISHED'

export interface PlayerLiveState {
  x: number
  y: number
  z: number
  yaw: number
  roll: number
  speed: number
  progress: number
  isDrifting: boolean
  isBoosting: boolean
  ts: number
}

export interface RoomPlayer {
  id: string
  name: string
  carId: CarId
  slot: number
  colorHex: string
  finished: boolean
  finishTime: number | null
  state?: PlayerLiveState
}

export interface RoomData {
  hostId: string
  trackId: string
  status: RoomStatus
  startAt: number
  createdAt: number
  players?: Record<string, Omit<RoomPlayer, 'id'>>
}

export interface MultiplayerStanding {
  id: string
  name: string
  carId: CarId
  slot: number
  colorHex: string
  finished: boolean
  finishTime: number | null
  progress: number
  rank: number
}

export interface MultiplayerTelemetry {
  isConfigured: boolean
  connected: boolean
  roomCode: string | null
  localPlayerId: string
  hostId: string | null
  isHost: boolean
  trackId: string
  status: RoomStatus | null
  countdownText: string | null
  countdownLocked: boolean
  standings: MultiplayerStanding[]
  localRank: number
  error: string | null
}

export type GhostKind = 'PB' | 'CHALLENGE' | 'RIVAL'

/** [t, x, y, z, yaw, roll, progress] */
export type GhostFrame = [number, number, number, number, number, number, number]

export interface GhostRecording {
  version: 1
  trackId: string
  carId: CarId
  racerName: string
  totalTime: number
  frames: GhostFrame[]
}

export type SurfaceAudioType = SurfaceType

export type HudFeedbackTone = 'amber' | 'sky' | 'emerald' | 'gold' | 'red'

export interface HudFeedbackEvent {
  id: number
  label: string
  tone: HudFeedbackTone
}

export interface SurfaceProfile {
  id: SurfaceType
  name: string
  gripMult: number
  driftSlipMult: number
  lateralDampingMult: number
  speedMult: number
  boostChargeMult: number
  highSpeedSparks?: boolean
  iceSpray?: boolean
  roadColor: string
  shoulderColor: string
  wallColor: string
  curbPrimaryColor: string
  curbSecondaryColor: string
  skidColor: string
  skidOpacity: number
  puffColor: string
  badgeBg: string
  badgeText: string
}

export interface CarStats {
  speed: number
  drift: number
  boost: number
}

export interface CarModifiers {
  speedMult: number
  boostSpeedMult: number
  accelMult: number
  turnMult: number
  tireGripMult: number
  boostChargeMult: number
  boostDurationMult: number
  lowGripMitigation: number
}

export interface CarDefinition {
  id: CarId
  name: string
  tagline: string
  price: number
  accentColor: string
  stats: CarStats
  modifiers: CarModifiers
}

export interface SaveData {
  racerName: string
  ghostEnabled: boolean
  totalCoins: number
  bestTimes: Record<string, number>
  bestMedals: Record<string, MedalTier>
  unlockedTrackIds: string[]
  unlockedCarIds: CarId[]
  selectedCarId: CarId
  handlingMode: HandlingMode
  upgrades: Record<CarId, CarUpgradeLevels>
  trackStars: Record<string, TrackStarsEntry>
  goldFinishUnlocked: boolean
  useGoldFinish: boolean
  hasCompletedOnboarding: boolean
  dailyStreak: number
  lastLoginDate: string | null
  claimedToday: boolean
  dailyMissions: DailyMissionsRecord
  unlockedPaints: PaintId[]
  equippedPaint: PaintId
  proSpecUnlocked: boolean
  useProSpec: boolean
  endlessBestScore: number
  endlessBestCheckpoints: number
  totalRacesCompleted: number
}

export interface InputState {
  /** +1 = steer left (+yaw), -1 = steer right (-yaw) */
  steer: number
  throttle: number
  brake: number
  drift: boolean
  boost: boolean
  aimTarget: { x: number; z: number } | null
}

export interface TrackControlPoint {
  x: number
  y: number
  z: number
  width?: number
}

export interface TrackRatioRange {
  startRatio: number
  endRatio: number
  lateralRatio?: number
  widthRatio?: number
}

export interface IcePatchPlacement {
  ratio: number
  lateralRatio: number
  radiusLength?: number
  radiusWidth?: number
}

export interface TrackSurfaceOverride {
  startRatio: number
  endRatio: number
  surface: SurfaceType
}

export interface ConePlacement {
  ratio: number
  lateralRatio: number
}

export interface CoinPlacement {
  ratio: number
  lateralRatio: number
  yOffset?: number
}

export interface MedalTimes {
  gold: number
  silver: number
  bronze: number
}

export interface TrackSectionDef {
  controlPoints: ReadonlyArray<TrackControlPoint>
  sampleCount: number
  endsWithJumpRamp?: boolean
}

export interface TrackDefinition {
  id: string
  number: number
  name: string
  primarySurface: SurfaceType
  isMixedSurface?: boolean
  environment: TrackEnvironment
  surfaceOverrides?: ReadonlyArray<TrackSurfaceOverride>
  defaultWidth: number
  sampleCount: number
  sections: ReadonlyArray<TrackSectionDef>
  controlPoints: ReadonlyArray<TrackControlPoint>
  boostPads: ReadonlyArray<TrackRatioRange>
  checkpointRatios: ReadonlyArray<number>
  noOuterRailRanges: ReadonlyArray<TrackRatioRange>
  cones: ReadonlyArray<ConePlacement>
  coins: ReadonlyArray<CoinPlacement>
  icePatches?: ReadonlyArray<IcePatchPlacement>
  medalTimes: MedalTimes
  driftMasterScore: number
  unlockedByDefault?: boolean
  unlocksAfterTrackId?: string
  unlockCost: number
  skyTop: string
  skyHorizon: string
  fogColor: string
  groundColorA: string
  groundColorB: string
  isWaterGround: boolean
}

export type CurbSide = 'none' | 'left' | 'right'

export interface TrackSample {
  index: number
  sectionId: number
  surface: SurfaceType
  position: THREE.Vector3
  tangent: THREE.Vector3
  right: THREE.Vector3
  width: number
  distance: number
  progress: number
  hasLeftWall: boolean
  hasRightWall: boolean
  innerCurbSide: CurbSide
  isBoostPad: boolean
  boostPadLateralRatio: number
  boostPadWidthRatio: number
  isJumpRamp: boolean
}

export interface TrackQueryResult {
  sampleIndex: number
  sectionId: number
  surface: SurfaceType
  roadY: number
  signedLateralOffset: number
  progress: number
  width: number
  isOnBoostPad: boolean
  isOnJumpRamp: boolean
  isOverWaterGap: boolean
  hasLeftRail: boolean
  hasRightRail: boolean
  isBeyondTrackEnds: boolean
  tangent: THREE.Vector3
  right: THREE.Vector3
  closestPoint: THREE.Vector3
}

export interface EngineEventCallbacks {
  onBoostStart?: () => void
  onBoostPadHit?: (position: THREE.Vector3) => void
  onConeHit?: (position: THREE.Vector3) => void
  onCoinCollect?: (position: THREE.Vector3) => void
  onWallScrape?: (position: THREE.Vector3, intensity: number) => void
  onWallSlam?: (position: THREE.Vector3) => void
  onIcePatchEnter?: (position: THREE.Vector3) => void
  onJumpLaunch?: (position: THREE.Vector3) => void
  onLanding?: (position: THREE.Vector3, impactSpeed: number) => void
  onWaterSplash?: (position: THREE.Vector3) => void
  onDriftComboUp?: (level: number) => void
  onEndlessLoopWrap?: () => void
  onFinish?: (medal: MedalTier, finishTime: number, trackId: string) => void
}

export interface CarState {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  moveYaw: number
  travelAngle: number
  visualDriftAngle: number
  yaw: number
  angularVel: number
  landingBounceOffset: number
  landingBouncePitch: number
  roadPitch: number
  tumblePitch: number
  tumbleRoll: number
  speed: number
  forwardSpeed: number
  lateralSpeed: number
  slipAngleRad: number
  frontWheelSteer: number
  wheelSpin: number
  bodyRoll: number
  bodyPitch: number
  isGrounded: boolean
  isDrifting: boolean
  isBoosting: boolean
  isBraking: boolean
  wasOnJumpRamp: boolean
  isOnIcePatch: boolean
  activeSurface: SurfaceType
  boostCharge: number
  driftCombo: number
  driftHoldTime: number
  boostPadTimer: number
  respawnTimer: number
  lastCheckpointIndex: number
  currentSampleIndex: number
  currentTangentX: number
  currentTangentZ: number
  progress: number
  elapsedTime: number
  finished: boolean
  finishTime: number | null
  conesHit: number
  totalCones: number
  coinsCollected: number
  totalCoinsInTrack: number
}

export interface ComboTelemetry {
  unbankedPoints: number
  multiplier: number
  graceRatio: number
  totalBankedScore: number
  comboCoinsEarned: number
  active: boolean
}

export interface RaceStandingEntry {
  id: string
  name: string
  carId: CarId
  colorHex: string
  progress: number
  finished: boolean
  finishTime: number | null
  rank: number
  isPlayer: boolean
}

export interface HudTelemetry {
  phase: RunPhase
  trackId: string
  trackName: string
  activeSurface: SurfaceType
  handlingMode: HandlingMode
  singlePlayerMode: SinglePlayerMode
  selectedCarId: CarId
  elapsedTime: number
  finishTime: number | null
  speedKmh: number
  boostCharge: number
  isBoosting: boolean
  speedLinesActive: boolean
  isDrifting: boolean
  driftCombo: number
  progress: number
  isRespawning: boolean
  conesHit: number
  totalCones: number
  coinsCollected: number
  totalCoinsInTrack: number
  medalTimes: MedalTimes
  isMuted: boolean
  audioState: 'uninitialized' | AudioContextState
  isPaused: boolean
  multiplayerMenuOpen: boolean
  ghostEnabled: boolean
  hasActiveGhost: boolean
  splitDelta: number | null
  showOnboardingHint: boolean
  countdownText: string | null
  combo: ComboTelemetry
  isAiRaceActive: boolean
  raceStandings: RaceStandingEntry[]
  localRaceRank: number
  endless: EndlessTelemetry | null
  multiplayer: MultiplayerTelemetry | null
}
