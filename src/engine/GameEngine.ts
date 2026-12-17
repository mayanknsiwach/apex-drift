import * as THREE from 'three'
import { createAllStockUpgrades, getCarDefinition } from '../config/cars'
import { getSurfaceProfile } from '../config/surfaces'
import { COASTAL_VIADUCT_TRACK, getTrackById } from '../config/tracks'
import type {
  CarId,
  CarUpgradeLevels,
  EngineEventCallbacks,
  GhostKind,
  GhostRecording,
  HandlingMode,
  HudFeedbackTone,
  HudTelemetry,
  MedalTier,
  MultiplayerStanding,
  PaintId,
  RaceStandingEntry,
  RunPhase,
  SinglePlayerMode,
  SurfaceType,
  TrackDefinition,
} from '../types/game'
import { loadGhostRecording, saveGhostRecordingIfBest } from '../utils/storage'
import {
  cgGameplayStart,
  cgGameplayStop,
  notifySceneReady,
} from '../utils/crazyGames'
import { AIRacerManager, PLAYER_SINGLEPLAYER_GRID_LAT } from './AIRacerManager'
import { AudioManager, surfaceIdToAudioType } from './AudioManager'
import { CameraRig } from './CameraRig'
import { CarMesh } from './CarMesh'
import { CoinManager } from './CoinManager'
import { ComboManager } from './ComboManager'
import { DriftPhysics, FIXED_DT } from './DriftPhysics'
import { DriftVFX } from './DriftVFX'
import { EndlessManager } from './EndlessManager'
import { GhostManager } from './GhostManager'
import { InputManager } from './InputManager'
import {
  GRID_LATERAL_OFFSETS,
  MultiplayerManager,
} from './MultiplayerManager'
import { RacerGhostMesh } from './RacerGhostMesh'
import { TrackBuilder } from './TrackBuilder'
import type { BuiltTrackWorld } from './TrackBuilder'
import { TrackFeatures } from './TrackFeatures'
import { TrackSpline } from './TrackSpline'

const SPEED_TO_KMH = 3.6
const TELEMETRY_INTERVAL = 0.09 // ~11 Hz throttled React HUD updates

export interface GameEngineHooks {
  onTelemetry: (telemetry: HudTelemetry) => void
  onFeedback?: (label: string, tone: HudFeedbackTone) => void
  onOnboardingCompleted?: () => void
  onRaceFinished?: (info: {
    trackId: string
    finishTime: number
    medal: MedalTier
    coinsCollected: number
    comboScore: number
    comboCoins: number
    aiPlacementRank: number | null
    isEndless: boolean
    endlessCheckpoints: number
    propsSmashed: number
    boostPadsHit: number
    maxComboMultiplier: number
    overtakesCount: number
    recording: GhostRecording
    savedNewPbGhost: boolean
    multiplayerRank: number | null
  }) => void
}

export class GameEngine {
  private readonly container: HTMLElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly carMesh: CarMesh
  private readonly vfx: DriftVFX
  private readonly cameraRig: CameraRig
  private readonly audio: AudioManager
  private readonly ghostManager: GhostManager
  private readonly comboManager: ComboManager
  private readonly aiManager: AIRacerManager
  private readonly endlessManager: EndlessManager
  private readonly multiplayer: MultiplayerManager
  public readonly inputManager: InputManager
  private readonly sunLight: THREE.DirectionalLight
  private readonly hooks: GameEngineHooks
  private readonly physicsCallbacks: EngineEventCallbacks

  private trackDef: TrackDefinition
  private spline: TrackSpline
  private world: BuiltTrackWorld
  private trackFeatures: TrackFeatures
  private coinManager: CoinManager
  private readonly physics: DriftPhysics
  private ghostMesh: RacerGhostMesh | null = null
  private challengeGhost: GhostRecording | null = null
  private readonly rivalEntries = new Map<
    string,
    { mesh: RacerGhostMesh; name: string; slot: number }
  >()
  private readonly rivalPuffCooldowns = new Map<string, number>()

  private selectedCarId: CarId
  private racerName: string
  private ghostEnabled: boolean
  private carUpgrades: Record<CarId, CarUpgradeLevels>
  private equippedPaint: PaintId
  private useProSpec: boolean
  private hasCompletedOnboarding: boolean
  private endlessBestScore = 0
  private endlessBestCheckpoints = 0
  private runPropsSmashed = 0
  private runBoostPadsHit = 0
  private runOvertakes = 0
  private onboardingSteerTime = 0
  private singlePlayerMode: SinglePlayerMode = 'RACE'
  private isPaused = false
  private isAdPaused = false
  private mpMenuOpen = false
  private lastAudioSurface: SurfaceType
  private phase: RunPhase = 'TITLE'
  private activeMultiplayerStartAt = 0
  private countdownLocked = false
  private countdownDisplayText: string | null = null
  private goDisplayTimer = 0
  private lastCountdownBeep = 4
  private spCountdownTimer = 0
  private spCountdownGoTimer = 0
  private spCountdownText: string | null = null
  private aiRaceElapsed = 0
  private speedLinesTimer = 0
  private rafId: number | null = null
  private lastFrameMs = 0
  private accumulator = 0
  private worldElapsed = 0
  private telemetryTimer = 0
  private scrapeSparkCooldown = 0
  private disposed = false

  constructor(
    container: HTMLElement,
    hooks: GameEngineHooks,
    initialTrackId = COASTAL_VIADUCT_TRACK.id,
    initialCarId: CarId = 'dune-hauler',
    initialMode: HandlingMode = 'ARCADE',
    initialRacerName = 'DRIVER',
    initialGhostEnabled = true,
    initialUpgrades: Record<CarId, CarUpgradeLevels> = createAllStockUpgrades(),
    initialPaint: PaintId = 'stock',
    initialProSpec = false,
    initialOnboardingCompleted = false,
    initialEndlessBestScore = 0,
    initialEndlessBestCheckpoints = 0,
  ) {
    this.container = container
    this.hooks = hooks
    this.selectedCarId = initialCarId
    this.racerName = initialRacerName
    this.ghostEnabled = initialGhostEnabled
    this.carUpgrades = initialUpgrades
    this.equippedPaint = initialPaint
    this.useProSpec = initialProSpec
    this.hasCompletedOnboarding = initialOnboardingCompleted
    this.endlessBestScore = initialEndlessBestScore
    this.endlessBestCheckpoints = initialEndlessBestCheckpoints
    this.trackDef = getTrackById(initialTrackId)
    this.lastAudioSurface = this.trackDef.primarySurface

    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.renderer.setSize(width, height)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.06
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.scene.fog = new THREE.Fog(this.trackDef.fogColor, 380, 1280)

    const hemiLight = new THREE.HemisphereLight('#E0F2FE', '#14B8C4', 0.95)
    this.scene.add(hemiLight)

    this.sunLight = new THREE.DirectionalLight('#FFF8E7', 2.05)
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(1024, 1024)
    this.sunLight.shadow.camera.near = 10
    this.sunLight.shadow.camera.far = 260
    const shadowExtent = 46
    this.sunLight.shadow.camera.left = -shadowExtent
    this.sunLight.shadow.camera.right = shadowExtent
    this.sunLight.shadow.camera.top = shadowExtent
    this.sunLight.shadow.camera.bottom = -shadowExtent
    this.sunLight.shadow.bias = -0.0005
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    this.spline = new TrackSpline(this.trackDef)
    this.world = TrackBuilder.build(this.spline)
    this.scene.add(this.world.group)

    this.audio = new AudioManager()
    this.audio.setSurfaceType(surfaceIdToAudioType(this.trackDef.primarySurface))

    this.carMesh = new CarMesh(
      this.selectedCarId,
      this.equippedPaint,
      this.useProSpec,
    )
    this.scene.add(this.carMesh.root)

    this.trackFeatures = new TrackFeatures(this.spline)
    this.scene.add(this.trackFeatures.group)

    this.coinManager = new CoinManager(this.spline)
    this.scene.add(this.coinManager.group)

    this.aiManager = new AIRacerManager()
    this.scene.add(this.aiManager.group)

    this.endlessManager = new EndlessManager()
    this.endlessManager.buildForTrack(this.spline)
    this.scene.add(this.endlessManager.group)

    this.vfx = new DriftVFX()
    this.scene.add(this.vfx.group)

    this.comboManager = new ComboManager({
      onMultiplierUp: (mult) => {
        if (mult >= 2) {
          this.audio.playDriftComboUp(mult - 1)
        }
      },
      onComboBanked: (banked, usedMult) => {
        this.audio.playComboBank()
        this.hooks.onFeedback?.(`+${banked.toLocaleString()} BANKED!`, 'gold')
        if (this.endlessManager.isActive() && usedMult >= 3) {
          this.endlessManager.addDriftTimeBonus(2.0)
          this.hooks.onFeedback?.('+2.0s DRIFT TIME BONUS!', 'emerald')
        }
      },
      onComboLost: () => {
        this.audio.playComboLost()
        this.hooks.onFeedback?.('COMBO LOST!', 'red')
      },
    })

    this.ghostManager = new GhostManager()
    this.cameraRig = new CameraRig(width / height)

    this.physicsCallbacks = {
      onBoostStart: () => {
        this.audio.playBoostStart()
        this.cameraRig.triggerImpactShake(0.16, 0.12)
      },
      onBoostPadHit: () => {
        this.audio.playBoostPad()
        this.cameraRig.triggerImpactShake(0.2, 0.14)
        this.speedLinesTimer = 0.65
        this.runBoostPadsHit += 1
        this.comboManager.addChainEvent(100)
        this.hooks.onFeedback?.('PAD BOOST! +100', 'amber')
      },
      onIcePatchEnter: () => {
        this.hooks.onFeedback?.('ICE SLICK!', 'sky')
      },
      onCoinCollect: (pos) => {
        this.audio.playCoinCollect()
        this.vfx.spawnCoinSparkles(pos)
      },
      onWallScrape: (pos, intensity) => {
        this.audio.playWallScrape(intensity)
        if (this.scrapeSparkCooldown <= 0) {
          this.scrapeSparkCooldown = 0.045
          this.vfx.spawnWallScrapeSparks(
            pos,
            this.physics.state.vx,
            this.physics.state.vz,
            intensity,
          )
        }
      },
      onWallSlam: () => {
        this.comboManager.breakCombo()
      },
      onJumpLaunch: () => {
        this.audio.playJumpLaunch()
        this.hooks.onFeedback?.('BIG AIR!', 'sky')
      },
      onLanding: (pos, impactSpeed) => {
        this.audio.playLanding(impactSpeed)
        this.vfx.spawnLandingDust(pos, impactSpeed)
        const shakeAmp = Math.min(0.38, Math.max(0.14, impactSpeed * 0.025))
        this.cameraRig.triggerImpactShake(shakeAmp, 0.14, 1.0)
        if (impactSpeed > 5.5) {
          this.hooks.onFeedback?.('CLEAN LANDING', 'emerald')
        }
      },
      onWaterSplash: (pos) => {
        this.audio.playWaterSplash()
        this.vfx.triggerWaterSplash(pos)
        this.comboManager.breakCombo()
      },
      onDriftComboUp: (level) => {
        this.audio.playDriftComboUp(level)
      },
      onEndlessLoopWrap: () => {
        this.endlessManager.onLoopWrapped()
        this.trackFeatures.reset()
        this.coinManager.reset()
        this.vfx.breakSkidRibbon()
        this.carMesh.sync(this.physics.state, this.worldElapsed)
        this.cameraRig.snapTo(this.physics.state, this.phase)
        const loopNum = this.endlessManager.getTelemetry()?.loopNumber ?? 2
        this.hooks.onFeedback?.(`LOOP #${loopNum}!`, 'emerald')
      },
      onFinish: (medal, finishTime, trackId) => {
        this.audio.playFinishFanfare()
        this.comboManager.bankNow()
        const comboSnap = this.comboManager.getTelemetry()
        const maxComboMultiplier = this.comboManager.getMaxMultiplierReached()
        const isEndless = this.endlessManager.isActive()
        const endlessCheckpoints = isEndless
          ? this.endlessManager.getCheckpointsCleared()
          : 0
        if (isEndless) {
          this.endlessManager.stop()
        }
        const multiplayerRank = this.multiplayer.isInRoom()
          ? this.multiplayer.reportFinished(finishTime)
          : null
        const aiPlacementRank =
          !isEndless && multiplayerRank === null && this.isAiRaceActive()
            ? this.aiManager
                .getStandings(this.racerName, this.selectedCarId, this.physics.state)
                .find((entry) => entry.isPlayer)?.rank ?? 1
            : null
        const recording = this.ghostManager.finalizeRecording(
          this.physics.state,
          finishTime,
        )
        const savedNewPbGhost =
          !isEndless && !this.multiplayer.isInRoom()
            ? saveGhostRecordingIfBest(recording)
            : false
        this.hooks.onRaceFinished?.({
          trackId,
          finishTime,
          medal,
          coinsCollected: this.physics.state.coinsCollected,
          comboScore: comboSnap.totalBankedScore,
          comboCoins: comboSnap.comboCoinsEarned,
          aiPlacementRank,
          isEndless,
          endlessCheckpoints,
          propsSmashed: this.runPropsSmashed,
          boostPadsHit: this.runBoostPadsHit,
          maxComboMultiplier,
          overtakesCount: this.runOvertakes,
          recording,
          savedNewPbGhost,
          multiplayerRank,
        })
      },
    }

    this.multiplayer = new MultiplayerManager({
      onRoomUpdated: (mpTelemetry) => {
        if (
          mpTelemetry.roomCode &&
          mpTelemetry.trackId &&
          mpTelemetry.trackId !== this.trackDef.id &&
          mpTelemetry.status === 'LOBBY'
        ) {
          this.loadTrack(mpTelemetry.trackId)
        }
        if (mpTelemetry.roomCode) {
          this.reconcileRivalMeshes(
            mpTelemetry.standings,
            mpTelemetry.localPlayerId,
          )
        } else {
          this.disposeAllRivals()
        }
        this.emitTelemetry()
      },
      onTrackChanged: (trackId) => {
        if (trackId && trackId !== this.trackDef.id) {
          this.loadTrack(trackId)
        }
      },
      onStatusChanged: (status, startAt, trackId) => {
        if (status === 'COUNTDOWN' && startAt > 0) {
          if (this.activeMultiplayerStartAt !== startAt) {
            this.enterMultiplayerCountdown(trackId, startAt)
          }
        } else if (status === 'LOBBY') {
          if (this.phase === 'RACING' || this.phase === 'FINISHED') {
            this.returnToMultiplayerLobby()
          }
        }
      },
    })

    this.physics = new DriftPhysics(
      this.spline,
      getCarDefinition(this.selectedCarId),
      this.physicsCallbacks,
    )
    this.physics.setCarSpecs(
      this.carUpgrades[this.selectedCarId],
      false,
      this.useProSpec,
    )
    this.physics.setTotalProps(this.trackFeatures.totalProps)
    this.physics.setHandlingMode(initialMode)

    this.inputManager = new InputManager(
      this.renderer.domElement,
      this.cameraRig.camera,
      () => {
        if (this.multiplayer.isInRoom()) {
          if (
            this.phase === 'RACING' &&
            !this.countdownLocked &&
            !this.physics.state.finished
          ) {
            this.physics.respawnKeepRaceClock()
            this.vfx.breakSkidRibbon()
          }
        } else if (this.phase === 'RACING' || this.phase === 'FINISHED') {
          this.restartRace()
        }
      },
      () => {
        this.toggleMute()
      },
      () => {
        if (this.phase === 'RACING') {
          this.togglePause()
        }
      },
    )

    this.carMesh.sync(this.physics.state, 0)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)

    window.addEventListener('resize', this.handleResize)
    document.addEventListener('visibilitychange', this.handleVisibilityAutoPause)
    this.emitTelemetry()
    this.startLoop()
    notifySceneReady()
  }

  private handleVisibilityAutoPause = (): void => {
    if (document.hidden) {
      cgGameplayStop()
      if (this.phase === 'RACING' && !this.isPaused) {
        this.setPaused(true)
      }
    } else if (
      this.phase === 'RACING' &&
      !this.isPaused &&
      !this.isAdPaused &&
      !(this.multiplayer.isInRoom() && this.countdownLocked)
    ) {
      cgGameplayStart()
    }
  }

  public setRacerName(name: string): void {
    this.racerName = name
    this.multiplayer.syncLocalLoadout(this.racerName, this.selectedCarId)
  }

  public setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled
    if (this.ghostMesh) {
      this.ghostMesh.setVisible(enabled && this.phase === 'RACING')
    }
    this.emitTelemetry()
  }

  public setSinglePlayerMode(mode: SinglePlayerMode): void {
    this.singlePlayerMode = mode
    if (!this.isAiRaceActive()) {
      this.aiManager.setVisible(false)
    }
    this.emitTelemetry()
  }

  private isAiRaceActive(): boolean {
    return (
      !this.multiplayer.isInRoom() &&
      this.singlePlayerMode === 'RACE' &&
      !this.challengeGhost
    )
  }

  public setChallengeGhost(recording: GhostRecording | null): void {
    this.challengeGhost = recording
  }

  public setAdPaused(paused: boolean): void {
    this.isAdPaused = paused
    this.audio.setPaused(paused || this.isPaused)
    if (paused) {
      this.inputManager.clearTouchPointers()
      cgGameplayStop()
    } else if (
      this.phase === 'RACING' &&
      !this.isPaused &&
      !(this.multiplayer.isInRoom() && this.countdownLocked)
    ) {
      cgGameplayStart()
    }
    this.emitTelemetry()
  }

  public setPaused(paused: boolean): void {
    if (this.phase !== 'RACING') {
      this.isPaused = false
      this.mpMenuOpen = false
      this.audio.setPaused(this.isAdPaused)
      cgGameplayStop()
      return
    }
    if (this.multiplayer.isInRoom()) {
      // Live multiplayer never freezes physics or shared stopwatch
      this.isPaused = false
      this.mpMenuOpen = paused
      this.audio.setPaused(this.isAdPaused)
      if (paused) {
        this.inputManager.clearTouchPointers()
      }
      this.emitTelemetry()
      return
    }
    this.isPaused = paused
    this.mpMenuOpen = false
    this.audio.setPaused(paused || this.isAdPaused)
    if (paused) {
      this.inputManager.clearTouchPointers()
      cgGameplayStop()
    } else if (!this.isAdPaused) {
      cgGameplayStart()
    }
    this.emitTelemetry()
  }

  public togglePause(): void {
    if (this.multiplayer.isInRoom()) {
      this.setPaused(!this.mpMenuOpen)
      return
    }
    this.setPaused(!this.isPaused)
  }

  private disposeGhostMesh(): void {
    if (this.ghostMesh) {
      this.scene.remove(this.ghostMesh.root)
      this.ghostMesh.dispose()
      this.ghostMesh = null
    }
  }

  private prepareActiveGhost(): void {
    this.disposeGhostMesh()

    let recording: GhostRecording | null = null
    let kind: GhostKind = 'PB'

    if (this.challengeGhost && this.challengeGhost.trackId === this.trackDef.id) {
      recording = this.challengeGhost
      kind = 'CHALLENGE'
    } else {
      recording = loadGhostRecording(this.trackDef.id)
      kind = 'PB'
    }

    this.ghostManager.setActiveGhost(recording)
    if (recording) {
      this.ghostMesh = new RacerGhostMesh(
        recording.carId,
        kind,
        recording.racerName,
        recording.totalTime,
      )
      this.ghostMesh.setVisible(this.ghostEnabled && this.phase === 'RACING')
      this.scene.add(this.ghostMesh.root)
      const pose0 = this.ghostManager.samplePlaybackAt(0)
      if (pose0) {
        this.ghostMesh.setPose(pose0.x, pose0.y, pose0.z, pose0.yaw, pose0.roll)
      }
    }
  }

  public loadTrack(trackId: string): void {
    const nextDef = getTrackById(trackId)
    if (nextDef.id === this.trackDef.id) {
      this.resetToShowcase()
      return
    }

    this.disposeGhostMesh()
    this.scene.remove(this.world.group)
    this.world.dispose()
    this.scene.remove(this.trackFeatures.group)
    this.trackFeatures.dispose()
    this.scene.remove(this.coinManager.group)
    this.coinManager.dispose()

    this.trackDef = nextDef
    this.scene.fog = new THREE.Fog(nextDef.fogColor, 380, 1280)

    this.spline = new TrackSpline(nextDef)
    this.world = TrackBuilder.build(this.spline)
    this.scene.add(this.world.group)

    this.trackFeatures = new TrackFeatures(this.spline)
    this.scene.add(this.trackFeatures.group)

    this.coinManager = new CoinManager(this.spline)
    this.scene.add(this.coinManager.group)

    this.endlessManager.buildForTrack(this.spline)

    this.physics.setTrackSpline(this.spline)
    this.physics.setTotalProps(this.trackFeatures.totalProps)
    this.vfx.reset()

    this.lastAudioSurface = nextDef.primarySurface
    this.audio.setSurfaceType(surfaceIdToAudioType(nextDef.primarySurface))

    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)
    this.emitTelemetry()
  }

  private syncPhysicsCarSpecs(): void {
    this.physics.setCarSpecs(
      this.carUpgrades[this.selectedCarId],
      this.multiplayer.isInRoom(),
      this.useProSpec,
    )
  }

  public setCar(
    carId: CarId,
    paintId: PaintId = this.equippedPaint,
    proSpec = this.useProSpec,
  ): void {
    this.selectedCarId = carId
    this.equippedPaint = paintId
    this.useProSpec = proSpec
    this.carMesh.setCarModel(carId, paintId, proSpec)
    this.physics.setCarDefinition(getCarDefinition(carId))
    this.syncPhysicsCarSpecs()
    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.multiplayer.syncLocalLoadout(this.racerName, this.selectedCarId)
    this.emitTelemetry()
  }

  public setCarUpgrades(upgrades: Record<CarId, CarUpgradeLevels>): void {
    this.carUpgrades = upgrades
    this.syncPhysicsCarSpecs()
  }

  public setPaintAndProSpec(paintId: PaintId, proSpec: boolean): void {
    this.equippedPaint = paintId
    this.useProSpec = proSpec
    this.carMesh.setCarModel(this.selectedCarId, paintId, proSpec)
    this.syncPhysicsCarSpecs()
    this.carMesh.sync(this.physics.state, this.worldElapsed)
  }

  public setEndlessRecords(bestScore: number, bestCheckpoints: number): void {
    this.endlessBestScore = bestScore
    this.endlessBestCheckpoints = bestCheckpoints
  }

  public setOnboardingCompleted(completed: boolean): void {
    this.hasCompletedOnboarding = completed
    this.emitTelemetry()
  }

  public playGarageUpgradeJuice(): void {
    this.audio.playUpgradeChime()
    this.carMesh.triggerCelebrateBounce()
  }

  public playStarStampSound(): void {
    this.audio.playStarStamp()
  }

  public enterTitleScreen(): void {
    this.isPaused = false
    this.mpMenuOpen = false
    this.audio.setPaused(this.isAdPaused)
    cgGameplayStop()
    this.disposeGhostMesh()
    this.ghostManager.setActiveGhost(null)
    if (this.multiplayer.isInRoom()) {
      void this.multiplayer.leaveRoom()
    }
    this.syncPhysicsCarSpecs()
    this.disposeAllRivals()
    this.aiManager.setVisible(false)
    this.endlessManager.stop()
    this.physics.setEndlessMode(false)
    this.comboManager.reset()
    this.activeMultiplayerStartAt = 0
    this.countdownLocked = false
    this.countdownDisplayText = null
    this.goDisplayTimer = 0
    this.lastCountdownBeep = 4
    this.spCountdownTimer = 0
    this.spCountdownGoTimer = 0
    this.spCountdownText = null
    this.speedLinesTimer = 0
    this.phase = 'TITLE'
    this.resetToShowcase()
  }

  public isFirebaseConfigured(): boolean {
    return this.multiplayer.isConfigured()
  }

  public async createMultiplayerRoom(): Promise<{
    ok: boolean
    code?: string
    error?: string
  }> {
    this.audio.unlock()
    return this.multiplayer.createRoom(
      this.racerName,
      this.selectedCarId,
      this.trackDef.id,
    )
  }

  public async joinMultiplayerRoom(
    roomCode: string,
  ): Promise<{ ok: boolean; error?: string }> {
    this.audio.unlock()
    return this.multiplayer.joinRoom(
      roomCode,
      this.racerName,
      this.selectedCarId,
    )
  }

  public async leaveMultiplayerRoom(): Promise<void> {
    this.activeMultiplayerStartAt = 0
    this.countdownLocked = false
    this.countdownDisplayText = null
    this.goDisplayTimer = 0
    this.lastCountdownBeep = 4
    this.mpMenuOpen = false
    this.disposeAllRivals()
    await this.multiplayer.leaveRoom()
    this.syncPhysicsCarSpecs()
    if (this.phase === 'RACING' || this.phase === 'FINISHED') {
      this.phase = 'TITLE'
      this.resetToShowcase()
    } else {
      this.emitTelemetry()
    }
  }

  public setMultiplayerTrack(trackId: string): void {
    this.multiplayer.setRoomTrack(trackId)
    if (this.multiplayer.isHost() && trackId !== this.trackDef.id) {
      this.loadTrack(trackId)
    }
  }

  public startMultiplayerRace(): void {
    this.audio.unlock()
    this.multiplayer.startRace()
  }

  public returnMultiplayerToLobby(): void {
    this.multiplayer.returnToLobby()
  }

  public clearMultiplayerError(): void {
    this.multiplayer.clearError()
  }

  private disposeAllRivals(): void {
    for (const entry of this.rivalEntries.values()) {
      this.scene.remove(entry.mesh.root)
      entry.mesh.dispose()
    }
    this.rivalEntries.clear()
    this.rivalPuffCooldowns.clear()
  }

  private reconcileRivalMeshes(
    standings: MultiplayerStanding[],
    localPlayerId: string,
  ): void {
    const activeIds = new Set<string>()
    const spawn = this.spline.getSpawnSample()
    const spawnYaw = Math.atan2(spawn.tangent.x, spawn.tangent.z)

    for (const st of standings) {
      if (st.id === localPlayerId) continue
      activeIds.add(st.id)

      const existing = this.rivalEntries.get(st.id)
      const needsRebuild =
        !existing ||
        existing.mesh.carId !== st.carId ||
        existing.mesh.colorHex !== st.colorHex ||
        existing.name !== st.name

      if (needsRebuild) {
        if (existing) {
          this.scene.remove(existing.mesh.root)
          existing.mesh.dispose()
        }
        const mesh = new RacerGhostMesh(
          st.carId,
          'RIVAL',
          st.name,
          0,
          st.colorHex,
        )
        const lat =
          GRID_LATERAL_OFFSETS[
            Math.max(0, Math.min(GRID_LATERAL_OFFSETS.length - 1, st.slot))
          ] ?? 0
        mesh.setPose(
          spawn.position.x + spawn.right.x * lat,
          spawn.position.y,
          spawn.position.z + spawn.right.z * lat,
          spawnYaw,
          0,
        )
        mesh.setVisible(this.phase === 'RACING' || this.phase === 'FINISHED')
        this.scene.add(mesh.root)
        this.rivalEntries.set(st.id, { mesh, name: st.name, slot: st.slot })
      } else if (existing) {
        existing.slot = st.slot
      }
    }

    for (const id of Array.from(this.rivalEntries.keys())) {
      if (!activeIds.has(id)) {
        const entry = this.rivalEntries.get(id)
        if (entry) {
          this.scene.remove(entry.mesh.root)
          entry.mesh.dispose()
        }
        this.rivalEntries.delete(id)
        this.rivalPuffCooldowns.delete(id)
      }
    }
  }

  private enterMultiplayerCountdown(trackId: string, startAt: number): void {
    this.audio.unlock()
    this.isPaused = false
    this.mpMenuOpen = false
    this.audio.setPaused(this.isAdPaused)
    cgGameplayStop()
    this.disposeGhostMesh()
    this.ghostManager.setActiveGhost(null)
    this.aiManager.setVisible(false)
    this.comboManager.reset()
    this.speedLinesTimer = 0
    this.spCountdownTimer = 0
    this.spCountdownGoTimer = 0
    this.spCountdownText = null

    if (trackId && trackId !== this.trackDef.id) {
      this.loadTrack(trackId)
    }

    const slot = this.multiplayer.getLocalSlot()
    this.syncPhysicsCarSpecs()
    this.physics.resetToGridSlot(slot, GRID_LATERAL_OFFSETS)
    this.physics.setTotalProps(this.trackFeatures.totalProps)
    this.trackFeatures.reset()
    this.coinManager.reset()
    this.vfx.reset()

    this.phase = 'RACING'
    this.accumulator = 0
    this.activeMultiplayerStartAt = startAt
    this.countdownLocked = true
    this.goDisplayTimer = 0
    this.lastCountdownBeep = 4
    this.countdownDisplayText = '3'

    const mp = this.multiplayer.getTelemetry()
    this.reconcileRivalMeshes(mp.standings, mp.localPlayerId)
    const spawn = this.spline.getSpawnSample()
    const spawnYaw = Math.atan2(spawn.tangent.x, spawn.tangent.z)
    for (const entry of this.rivalEntries.values()) {
      const lat =
        GRID_LATERAL_OFFSETS[
          Math.max(0, Math.min(GRID_LATERAL_OFFSETS.length - 1, entry.slot))
        ] ?? 0
      entry.mesh.setPose(
        spawn.position.x + spawn.right.x * lat,
        spawn.position.y,
        spawn.position.z + spawn.right.z * lat,
        spawnYaw,
        0,
      )
      entry.mesh.setVisible(true)
    }

    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)
    cgGameplayStart()
    this.emitTelemetry()
  }

  private returnToMultiplayerLobby(): void {
    this.isPaused = false
    this.mpMenuOpen = false
    this.audio.setPaused(this.isAdPaused)
    cgGameplayStop()
    this.disposeGhostMesh()
    this.aiManager.setVisible(false)
    this.comboManager.reset()
    this.activeMultiplayerStartAt = 0
    this.countdownLocked = false
    this.countdownDisplayText = null
    this.goDisplayTimer = 0
    this.lastCountdownBeep = 4
    this.spCountdownTimer = 0
    this.spCountdownGoTimer = 0
    this.spCountdownText = null
    this.speedLinesTimer = 0
    for (const entry of this.rivalEntries.values()) {
      entry.mesh.setVisible(false)
    }
    this.phase = 'TITLE'
    this.resetToShowcase()
  }

  public enterGarage(): void {
    this.isPaused = false
    this.audio.setPaused(this.isAdPaused)
    cgGameplayStop()
    this.disposeGhostMesh()
    this.aiManager.setVisible(false)
    this.endlessManager.stop()
    this.physics.setEndlessMode(false)
    this.comboManager.reset()
    this.spCountdownTimer = 0
    this.spCountdownGoTimer = 0
    this.spCountdownText = null
    this.speedLinesTimer = 0
    this.phase = 'GARAGE'
    this.resetToShowcase()
  }

  private resetToShowcase(): void {
    this.physics.reset()
    this.physics.setTotalProps(this.trackFeatures.totalProps)
    this.trackFeatures.reset()
    this.coinManager.reset()
    this.vfx.reset()
    this.aiManager.setVisible(false)
    this.endlessManager.stop()
    this.physics.setEndlessMode(false)
    this.comboManager.reset()
    this.accumulator = 0
    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)
    this.emitTelemetry()
  }

  public startRace(trackId?: string, skipCountdown = false): void {
    this.audio.unlock()
    this.isPaused = false
    this.audio.setPaused(this.isAdPaused)

    if (trackId && trackId !== this.trackDef.id) {
      this.loadTrack(trackId)
    }

    this.syncPhysicsCarSpecs()
    this.runPropsSmashed = 0
    this.runBoostPadsHit = 0
    this.runOvertakes = 0

    const isEndless =
      !this.multiplayer.isInRoom() &&
      this.singlePlayerMode === 'ENDLESS' &&
      !this.challengeGhost
    const aiRace = this.isAiRaceActive()

    this.physics.setEndlessMode(isEndless)
    if (isEndless) {
      this.physics.reset()
      this.aiManager.setVisible(false)
      this.endlessManager.start(
        this.spline,
        this.endlessBestScore,
        this.endlessBestCheckpoints,
      )
    } else if (aiRace) {
      this.endlessManager.stop()
      this.physics.resetToSinglePlayerGrid(PLAYER_SINGLEPLAYER_GRID_LAT, 0)
      this.aiManager.setVisible(true)
      this.aiManager.resetToGrid(this.spline)
      this.aiRaceElapsed = 0
    } else {
      this.endlessManager.stop()
      this.physics.reset()
      this.aiManager.setVisible(false)
    }

    this.physics.setTotalProps(this.trackFeatures.totalProps)
    this.trackFeatures.reset()
    this.coinManager.reset()
    this.vfx.reset()
    this.comboManager.reset()
    this.speedLinesTimer = 0
    this.phase = 'RACING'
    this.accumulator = 0
    this.lastAudioSurface = this.physics.state.activeSurface
    this.audio.setSurfaceType(surfaceIdToAudioType(this.lastAudioSurface))

    if (!isEndless) {
      this.prepareActiveGhost()
      this.ghostManager.startRecording(
        this.trackDef.id,
        this.selectedCarId,
        this.racerName,
        this.physics.state,
      )
    } else {
      this.disposeGhostMesh()
      this.ghostManager.setActiveGhost(null)
    }

    if (aiRace && !skipCountdown) {
      this.spCountdownTimer = 1.2
      this.spCountdownGoTimer = 0
      this.spCountdownText = 'READY'
      try {
        this.audio.playCountdownBeep(false)
      } catch {
        // Never allow audio initialization issues to block countdown startup
      }
    } else {
      this.spCountdownTimer = 0
      this.spCountdownGoTimer = 0
      this.spCountdownText = null
      try {
        cgGameplayStart()
      } catch {
        // Ignore SDK failure
      }
    }

    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)
    this.emitTelemetry()
  }

  public restartRace(): void {
    if (this.multiplayer.isInRoom()) {
      if (
        this.phase === 'RACING' &&
        !this.countdownLocked &&
        !this.physics.state.finished
      ) {
        this.physics.respawnKeepRaceClock()
        this.vfx.breakSkidRibbon()
      }
      return
    }
    this.startRace(undefined, true)
  }

  public setHandlingMode(mode: HandlingMode): void {
    this.physics.setHandlingMode(mode)
    this.emitTelemetry()
  }

  public toggleMute(): boolean {
    this.audio.unlock()
    const nextMuted = this.audio.toggleMute()
    this.emitTelemetry()
    return nextMuted
  }

  private handleResize = (): void => {
    if (this.disposed) return
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.renderer.setSize(width, height)
    this.cameraRig.setAspect(width / height)
  }

  private updateSunFollow(): void {
    const s = this.physics.state
    this.sunLight.position.set(s.x + 65, s.y + 95, s.z + 45)
    this.sunLight.target.position.set(s.x, s.y, s.z)
    this.sunLight.target.updateMatrixWorld()
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now()
    const tick = (nowMs: number) => {
      if (this.disposed) return
      const frameDt = Math.min(0.05, Math.max(0, (nowMs - this.lastFrameMs) / 1000))
      this.lastFrameMs = nowMs

      if (!this.isPaused && !this.isAdPaused) {
        this.worldElapsed += frameDt

        if (this.scrapeSparkCooldown > 0) {
          this.scrapeSparkCooldown = Math.max(0, this.scrapeSparkCooldown - frameDt)
        }

        this.inputManager.setAimOrigin(
          this.physics.state.x,
          this.physics.state.y,
          this.physics.state.z,
        )
        const input = this.inputManager.getInputState()
        const isRacing = this.phase === 'RACING'
        const isMultiplayer = this.multiplayer.isInRoom()

        if (isMultiplayer && isRacing && this.activeMultiplayerStartAt > 0) {
          const remainingMs =
            this.activeMultiplayerStartAt - this.multiplayer.getServerNow()
          if (remainingMs > 0) {
            this.countdownLocked = true
            const stepNum = remainingMs > 2000 ? 3 : remainingMs > 1000 ? 2 : 1
            const nextText = String(stepNum)
            if (stepNum < this.lastCountdownBeep) {
              this.lastCountdownBeep = stepNum
              this.countdownDisplayText = nextText
              this.audio.playCountdownBeep(false)
              this.emitTelemetry()
            } else if (this.countdownDisplayText !== nextText) {
              this.countdownDisplayText = nextText
            }
          } else {
            if (this.countdownLocked) {
              this.countdownLocked = false
              this.goDisplayTimer = 0.85
              this.countdownDisplayText = 'GO!'
              this.audio.playCountdownBeep(true)
              this.multiplayer.promoteStatusToRacing()
              cgGameplayStart()
              this.emitTelemetry()
            } else if (this.goDisplayTimer > 0) {
              this.goDisplayTimer = Math.max(0, this.goDisplayTimer - frameDt)
              if (this.goDisplayTimer <= 0) {
                this.countdownDisplayText = null
                this.emitTelemetry()
              }
            }
          }
        }

        if (this.speedLinesTimer > 0) {
          this.speedLinesTimer = Math.max(0, this.speedLinesTimer - frameDt)
        }

        if (!isMultiplayer && isRacing) {
          if (this.spCountdownTimer > 0) {
            this.spCountdownTimer = Math.max(0, this.spCountdownTimer - frameDt)
            if (this.spCountdownTimer <= 0) {
              this.spCountdownText = 'GO!'
              this.spCountdownGoTimer = 0.6
              try {
                this.audio.playCountdownBeep(true)
              } catch {
                // Never allow muted/suspended WebAudio to stall GO! transition
              }
              try {
                cgGameplayStart()
              } catch {
                // Ignore SDK failure
              }
              this.emitTelemetry()
            }
          } else if (this.spCountdownGoTimer > 0) {
            this.spCountdownGoTimer = Math.max(0, this.spCountdownGoTimer - frameDt)
            if (this.spCountdownGoTimer <= 0) {
              this.spCountdownText = null
              this.emitTelemetry()
            }
          }
        }

        const isCountdownLocked =
          (isMultiplayer && this.countdownLocked) ||
          (!isMultiplayer && this.spCountdownTimer > 0)
        const wasRespawning = this.physics.state.respawnTimer > 0

        if (
          !this.hasCompletedOnboarding &&
          isRacing &&
          !isCountdownLocked &&
          !this.physics.state.finished
        ) {
          if (Math.abs(input.steer) > 0.08 || input.aimTarget !== null) {
            this.onboardingSteerTime += frameDt
            if (this.onboardingSteerTime >= 1.5) {
              this.hasCompletedOnboarding = true
              this.hooks.onOnboardingCompleted?.()
              this.emitTelemetry()
            }
          }
        }

        this.accumulator += frameDt
        while (this.accumulator >= FIXED_DT) {
          this.physics.step(input, isRacing, isCountdownLocked)
          if (isRacing && !isCountdownLocked) {
            this.comboManager.update(this.physics.state, FIXED_DT, isRacing)
            if (!this.physics.state.finished) {
              this.ghostManager.recordStep(this.physics.state, FIXED_DT)
            }
          }
          this.accumulator -= FIXED_DT
        }

        if (isMultiplayer && isRacing) {
          this.multiplayer.broadcastState(this.physics.state)
        }

        if (wasRespawning && this.physics.state.respawnTimer <= 0) {
          this.vfx.breakSkidRibbon()
        }

        if (this.physics.state.activeSurface !== this.lastAudioSurface) {
          this.lastAudioSurface = this.physics.state.activeSurface
          const surfCfg = getSurfaceProfile(this.lastAudioSurface)
          this.audio.setSurfaceType(surfaceIdToAudioType(this.lastAudioSurface))
          if (isRacing && this.trackDef.isMixedSurface) {
            this.hooks.onFeedback?.(
              this.lastAudioSurface === 'ASPHALT'
                ? 'ASPHALT GRIP'
                : this.lastAudioSurface === 'ICE'
                  ? 'ENTERING ICE'
                  : surfCfg.name,
              this.lastAudioSurface === 'ICE'
                ? 'sky'
                : this.lastAudioSurface === 'DIRT'
                  ? 'amber'
                  : 'emerald',
            )
          }
        }

        if (isRacing) {
          this.trackFeatures.update(this.physics.state, frameDt, (hit) => {
            this.physics.awardConeHit()
            this.runPropsSmashed += 1
            this.audio.playPropSmash(hit.kind)
            this.vfx.spawnPropDebris(
              hit.position,
              this.physics.state.vx,
              this.physics.state.vz,
              hit.shardColor,
            )
            this.cameraRig.triggerImpactShake(0.12, 0.035)
            this.comboManager.addChainEvent(150)
            this.hooks.onFeedback?.('+150 SMASH!', 'amber')
          })
        }

        if (this.endlessManager.isActive() && isRacing) {
          this.endlessManager.step(
            this.physics.state,
            frameDt,
            isCountdownLocked,
            this.worldElapsed,
            {
              onCheckpoint: (cpNumber, addedSeconds, paceMult) => {
                this.physics.setEndlessPaceMult(paceMult)
                this.audio.playOvertakeChime()
                this.hooks.onFeedback?.(
                  `CHECKPOINT #${cpNumber} · +${addedSeconds.toFixed(1)}s`,
                  'sky',
                )
              },
              onTimeExpired: (totalElapsed) => {
                this.physics.forceFinishEndless(totalElapsed)
              },
            },
          )
        }

        if (this.isAiRaceActive() && (this.phase === 'RACING' || this.phase === 'FINISHED')) {
          const aiRunning = this.spCountdownTimer <= 0
          if (aiRunning) {
            this.aiRaceElapsed += frameDt
          }
          this.aiManager.update(
            this.spline,
            this.physics.state,
            this.aiRaceElapsed,
            frameDt,
            aiRunning,
            this.worldElapsed,
            (rivalName) => {
              this.runOvertakes += 1
              this.audio.playOvertakeChime()
              this.comboManager.addChainEvent(150)
              this.hooks.onFeedback?.(`OVERTAKE ${rivalName}! +150`, 'emerald')
            },
            (x, y, z, col) => {
              this.vfx.spawnExternalPuff(x, y, z, col)
            },
            (pushX, pushZ) => {
              this.physics.applySoftSeparation(pushX, pushZ)
            },
          )
        }

        this.coinManager.update(
          this.physics.state,
          this.worldElapsed,
          isRacing,
          (collectPos) => {
            this.physics.awardCoinCollect()
            this.physicsCallbacks.onCoinCollect?.(collectPos)
          },
        )

        // Update 60+ FPS interpolated Live Multiplayer Rivals
        if (isMultiplayer) {
          const showRivals = this.phase === 'RACING' || this.phase === 'FINISHED'
          const rivals = this.multiplayer.getInterpolatedRivals()
          const surfPuffColor = getSurfaceProfile(this.trackDef.primarySurface).puffColor
          for (const rival of rivals) {
            const entry = this.rivalEntries.get(rival.id)
            if (!entry) continue
            entry.mesh.setVisible(showRivals)
            if (showRivals) {
              entry.mesh.setPose(rival.x, rival.y, rival.z, rival.yaw, rival.roll)
              if (rival.isDrifting && this.phase === 'RACING') {
                const prevCd = this.rivalPuffCooldowns.get(rival.id) ?? 0
                if (prevCd <= 0) {
                  this.rivalPuffCooldowns.set(rival.id, 0.085)
                  this.vfx.spawnExternalPuff(rival.x, rival.y, rival.z, surfPuffColor)
                } else {
                  this.rivalPuffCooldowns.set(rival.id, prevCd - frameDt)
                }
              }
            }
          }
        }

        // Update 60+ FPS interpolated Ghost Car
        if (this.ghostMesh) {
          const showGhost = this.ghostEnabled && isRacing && !isMultiplayer
          this.ghostMesh.setVisible(showGhost)
          if (showGhost) {
            const pose = this.ghostManager.samplePlaybackAt(
              this.physics.state.elapsedTime,
            )
            if (pose) {
              this.ghostMesh.setPose(pose.x, pose.y, pose.z, pose.yaw, pose.roll)
            }
          }
        }

        if (this.phase === 'RACING' && this.physics.state.finished) {
          this.phase = 'FINISHED'
          this.disposeGhostMesh()
          cgGameplayStop()
          this.emitTelemetry()
        }

        this.audio.updateContinuous(this.physics.state, this.phase)
        this.world.update(this.worldElapsed)
        this.carMesh.sync(this.physics.state, this.worldElapsed)
        this.vfx.update(this.physics.state, input.aimTarget, isRacing, frameDt)
        this.updateSunFollow()
        this.cameraRig.update(this.physics.state, this.phase, frameDt, this.worldElapsed)

        if (isRacing || isMultiplayer) {
          this.telemetryTimer += frameDt
          if (this.telemetryTimer >= TELEMETRY_INTERVAL) {
            this.telemetryTimer = 0
            this.emitTelemetry()
          }
        }
      } else {
        this.audio.updateContinuous(this.physics.state, this.phase)
      }

      this.renderer.render(this.scene, this.cameraRig.camera)
      this.rafId = requestAnimationFrame(tick)
    }

    this.rafId = requestAnimationFrame(tick)
  }

  private emitTelemetry(): void {
    const s = this.physics.state
    const hasActiveGhost =
      !this.multiplayer.isInRoom() && Boolean(this.ghostManager.getActiveGhost())
    const splitDelta =
      this.phase === 'RACING' && hasActiveGhost && this.ghostEnabled
        ? this.ghostManager.getSplitDelta(s.progress, s.elapsedTime)
        : null
    const mpTelemetry = this.multiplayer.getTelemetry(
      s.progress,
      this.countdownDisplayText,
      this.countdownLocked,
    )
    const aiActive = this.isAiRaceActive()
    const raceStandings: RaceStandingEntry[] = aiActive
      ? this.aiManager.getStandings(this.racerName, this.selectedCarId, s)
      : []
    const localRaceRank =
      raceStandings.find((entry) => entry.isPlayer)?.rank ?? 1

    this.hooks.onTelemetry({
      phase: this.phase,
      trackId: this.trackDef.id,
      trackName: this.trackDef.name,
      activeSurface: s.activeSurface,
      handlingMode: this.physics.getHandlingMode(),
      singlePlayerMode: this.singlePlayerMode,
      selectedCarId: this.selectedCarId,
      elapsedTime: s.elapsedTime,
      finishTime: s.finishTime,
      speedKmh: Math.round(Math.abs(s.speed) * SPEED_TO_KMH),
      boostCharge: s.boostCharge,
      isBoosting: s.isBoosting,
      speedLinesActive: this.speedLinesTimer > 0,
      isDrifting: s.isDrifting,
      driftCombo: s.driftCombo,
      progress: s.progress,
      isRespawning: s.respawnTimer > 0,
      conesHit: s.conesHit,
      totalCones: s.totalCones,
      coinsCollected: s.coinsCollected,
      totalCoinsInTrack: s.totalCoinsInTrack,
      medalTimes: this.trackDef.medalTimes,
      isMuted: this.audio.isMuted(),
      audioState: this.audio.getContextState(),
      isPaused: this.isPaused,
      multiplayerMenuOpen: this.mpMenuOpen,
      ghostEnabled: this.ghostEnabled,
      hasActiveGhost,
      splitDelta,
      showOnboardingHint:
        !this.hasCompletedOnboarding &&
        this.phase === 'RACING' &&
        !((this.multiplayer.isInRoom() && this.countdownLocked) ||
          (!this.multiplayer.isInRoom() && this.spCountdownTimer > 0)),
      countdownText: this.multiplayer.isInRoom()
        ? this.countdownDisplayText
        : this.spCountdownText,
      combo: this.comboManager.getTelemetry(),
      isAiRaceActive: aiActive,
      raceStandings,
      localRaceRank,
      endless: this.endlessManager.getTelemetry(),
      multiplayer: mpTelemetry,
    })
  }

  public dispose(): void {
    this.disposed = true
    cgGameplayStop()
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    window.removeEventListener('resize', this.handleResize)
    document.removeEventListener('visibilitychange', this.handleVisibilityAutoPause)
    this.inputManager.dispose()
    this.audio.dispose()
    this.disposeGhostMesh()
    this.disposeAllRivals()
    this.multiplayer.dispose()
    this.aiManager.dispose()
    this.endlessManager.dispose()
    this.trackFeatures.dispose()
    this.coinManager.dispose()
    this.vfx.dispose()
    this.world.dispose()
    this.carMesh.dispose()
    this.renderer.dispose()
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement)
    }
  }
}
