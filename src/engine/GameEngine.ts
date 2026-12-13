import * as THREE from 'three'
import { getCarDefinition } from '../config/cars'
import { getSurfaceProfile } from '../config/surfaces'
import { COASTAL_VIADUCT_TRACK, getTrackById } from '../config/tracks'
import type {
  CarId,
  EngineEventCallbacks,
  GhostKind,
  GhostRecording,
  HandlingMode,
  HudFeedbackTone,
  HudTelemetry,
  MedalTier,
  MultiplayerStanding,
  RunPhase,
  SurfaceType,
  TrackDefinition,
} from '../types/game'
import { loadGhostRecording, saveGhostRecordingIfBest } from '../utils/storage'
import {
  cgGameplayStart,
  cgGameplayStop,
  notifySceneReady,
} from '../utils/crazyGames'
import { AudioManager, surfaceIdToAudioType } from './AudioManager'
import { CameraRig } from './CameraRig'
import { CarMesh } from './CarMesh'
import { CoinManager } from './CoinManager'
import { ConeManager } from './ConeManager'
import { DriftPhysics, FIXED_DT } from './DriftPhysics'
import { DriftVFX } from './DriftVFX'
import { GhostManager } from './GhostManager'
import { InputManager } from './InputManager'
import {
  GRID_LATERAL_OFFSETS,
  MultiplayerManager,
} from './MultiplayerManager'
import { RacerGhostMesh } from './RacerGhostMesh'
import { TrackBuilder } from './TrackBuilder'
import type { BuiltTrackWorld } from './TrackBuilder'
import { TrackSpline } from './TrackSpline'

const SPEED_TO_KMH = 3.6
const TELEMETRY_INTERVAL = 0.05 // ~20 Hz throttled React HUD updates

export interface GameEngineHooks {
  onTelemetry: (telemetry: HudTelemetry) => void
  onFeedback?: (label: string, tone: HudFeedbackTone) => void
  onRaceFinished?: (info: {
    trackId: string
    finishTime: number
    medal: MedalTier
    coinsCollected: number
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
  private readonly multiplayer: MultiplayerManager
  public readonly inputManager: InputManager
  private readonly sunLight: THREE.DirectionalLight
  private readonly hooks: GameEngineHooks
  private readonly physicsCallbacks: EngineEventCallbacks

  private trackDef: TrackDefinition
  private spline: TrackSpline
  private world: BuiltTrackWorld
  private coneManager: ConeManager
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
  ) {
    this.container = container
    this.hooks = hooks
    this.selectedCarId = initialCarId
    this.racerName = initialRacerName
    this.ghostEnabled = initialGhostEnabled
    this.trackDef = getTrackById(initialTrackId)
    this.lastAudioSurface = this.trackDef.primarySurface

    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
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
    this.sunLight.shadow.mapSize.set(2048, 2048)
    this.sunLight.shadow.camera.near = 10
    this.sunLight.shadow.camera.far = 260
    const shadowExtent = 62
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

    this.carMesh = new CarMesh(this.selectedCarId)
    this.scene.add(this.carMesh.root)

    this.coneManager = new ConeManager(this.spline)
    this.scene.add(this.coneManager.group)

    this.coinManager = new CoinManager(this.spline)
    this.scene.add(this.coinManager.group)

    this.vfx = new DriftVFX()
    this.scene.add(this.vfx.group)

    this.ghostManager = new GhostManager()
    this.cameraRig = new CameraRig(width / height)

    this.physicsCallbacks = {
      onBoostStart: () => {
        this.audio.playBoostStart()
        this.cameraRig.triggerImpactShake(0.16, 0.12)
      },
      onConeHit: (pos) => {
        this.audio.playConeHit()
        this.cameraRig.triggerImpactShake(0.14, 0.12)
        this.vfx.spawnWallScrapeSparks(pos, 0, 0, 0.6)
        this.hooks.onFeedback?.('+15% BOOST', 'amber')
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
      },
      onDriftComboUp: (level) => {
        this.audio.playDriftComboUp(level)
      },
      onFinish: (medal, finishTime, trackId) => {
        this.audio.playFinishFanfare()
        const multiplayerRank = this.multiplayer.isInRoom()
          ? this.multiplayer.reportFinished(finishTime)
          : null
        const recording = this.ghostManager.finalizeRecording(
          this.physics.state,
          finishTime,
        )
        const savedNewPbGhost = saveGhostRecordingIfBest(recording)
        this.hooks.onRaceFinished?.({
          trackId,
          finishTime,
          medal,
          coinsCollected: this.physics.state.coinsCollected,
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
    this.scene.remove(this.coneManager.group)
    this.coneManager.dispose()
    this.scene.remove(this.coinManager.group)
    this.coinManager.dispose()

    this.trackDef = nextDef
    this.scene.fog = new THREE.Fog(nextDef.fogColor, 380, 1280)

    this.spline = new TrackSpline(nextDef)
    this.world = TrackBuilder.build(this.spline)
    this.scene.add(this.world.group)

    this.coneManager = new ConeManager(this.spline)
    this.scene.add(this.coneManager.group)

    this.coinManager = new CoinManager(this.spline)
    this.scene.add(this.coinManager.group)

    this.physics.setTrackSpline(this.spline)
    this.vfx.reset()

    this.lastAudioSurface = nextDef.primarySurface
    this.audio.setSurfaceType(surfaceIdToAudioType(nextDef.primarySurface))

    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)
    cgGameplayStart()
    this.emitTelemetry()
  }

  public setCar(carId: CarId): void {
    this.selectedCarId = carId
    this.carMesh.setCarModel(carId)
    this.physics.setCarDefinition(getCarDefinition(carId))
    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.multiplayer.syncLocalLoadout(this.racerName, this.selectedCarId)
    this.emitTelemetry()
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
    this.disposeAllRivals()
    this.activeMultiplayerStartAt = 0
    this.countdownLocked = false
    this.countdownDisplayText = null
    this.goDisplayTimer = 0
    this.lastCountdownBeep = 4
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

    if (trackId && trackId !== this.trackDef.id) {
      this.loadTrack(trackId)
    }

    const slot = this.multiplayer.getLocalSlot()
    this.physics.resetToGridSlot(slot, GRID_LATERAL_OFFSETS)
    this.coneManager.reset()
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
    this.activeMultiplayerStartAt = 0
    this.countdownLocked = false
    this.countdownDisplayText = null
    this.goDisplayTimer = 0
    this.lastCountdownBeep = 4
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
    this.phase = 'GARAGE'
    this.resetToShowcase()
  }

  private resetToShowcase(): void {
    this.physics.reset()
    this.coneManager.reset()
    this.coinManager.reset()
    this.vfx.reset()
    this.accumulator = 0
    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)
    cgGameplayStart()
    this.emitTelemetry()
  }

  public startRace(trackId?: string): void {
    this.audio.unlock()
    this.isPaused = false
    this.audio.setPaused(this.isAdPaused)

    if (trackId && trackId !== this.trackDef.id) {
      this.loadTrack(trackId)
    }

    this.physics.reset()
    this.coneManager.reset()
    this.coinManager.reset()
    this.vfx.reset()
    this.phase = 'RACING'
    this.accumulator = 0

    this.prepareActiveGhost()
    this.ghostManager.startRecording(
      this.trackDef.id,
      this.selectedCarId,
      this.racerName,
      this.physics.state,
    )

    this.carMesh.sync(this.physics.state, this.worldElapsed)
    this.updateSunFollow()
    this.cameraRig.snapTo(this.physics.state, this.phase)
    cgGameplayStart()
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
    this.startRace()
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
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
      const frameDt = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000))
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

        const wasRespawning = this.physics.state.respawnTimer > 0

        this.accumulator += frameDt
        while (this.accumulator >= FIXED_DT) {
          this.physics.step(input, isRacing, isMultiplayer && this.countdownLocked)
          if (
            isRacing &&
            !this.physics.state.finished &&
            !(isMultiplayer && this.countdownLocked)
          ) {
            this.ghostManager.recordStep(this.physics.state, FIXED_DT)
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
          this.audio.setSurfaceType(surfaceIdToAudioType(this.lastAudioSurface))
        }

        if (isRacing) {
          this.coneManager.update(this.physics.state, frameDt, (hitPos) => {
            this.physics.awardConeHit()
            this.physicsCallbacks.onConeHit?.(hitPos)
          })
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

        this.telemetryTimer += frameDt
        if (this.telemetryTimer >= TELEMETRY_INTERVAL) {
          this.telemetryTimer = 0
          this.emitTelemetry()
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

    this.hooks.onTelemetry({
      phase: this.phase,
      trackId: this.trackDef.id,
      trackName: this.trackDef.name,
      activeSurface: s.activeSurface,
      handlingMode: this.physics.getHandlingMode(),
      selectedCarId: this.selectedCarId,
      elapsedTime: s.elapsedTime,
      finishTime: s.finishTime,
      speedKmh: Math.round(Math.abs(s.speed) * SPEED_TO_KMH),
      boostCharge: s.boostCharge,
      isBoosting: s.isBoosting,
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
    this.coneManager.dispose()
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
