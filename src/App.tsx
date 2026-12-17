import { useCallback, useEffect, useRef, useState } from 'react'
import { ChallengeModal } from './components/ChallengeModal'
import { DailyModal } from './components/DailyModal'
import { FinishOverlay } from './components/FinishOverlay'
import { GarageModal } from './components/GarageModal'
import { HUD } from './components/HUD'
import { MainMenu } from './components/MainMenu'
import { MobileControls } from './components/MobileControls'
import { MultiplayerLobby } from './components/MultiplayerLobby'
import { MultiplayerPodium } from './components/MultiplayerPodium'
import { PauseModal } from './components/PauseModal'
import { TrackSelect } from './components/TrackSelect'
import { canAffordAnyUpgradeOrCar, createStockUpgrades, MAX_UPGRADE_LEVEL } from './config/cars'
import { COASTAL_VIADUCT_TRACK, getTrackById, TRACKS } from './config/tracks'
import { GameEngine } from './engine/GameEngine'
import type { InputManager } from './engine/InputManager'
import type {
  CarId,
  DailyMissionMetric,
  GhostRecording,
  HandlingMode,
  HudFeedbackEvent,
  HudFeedbackTone,
  HudTelemetry,
  MedalTier,
  PaintId,
  SaveData,
  SinglePlayerMode,
  TrackStarKey,
  TrackStarsEntry,
  UpgradeCategory,
} from './types/game'
import {
  applyDailyStreakClaim,
  applyRunProgressToMissions,
  DAILY_CHEST_BONUS,
  isDailyChestReady,
  syncDailyState,
} from './utils/dailySystem'
import {
  buildChallengeUrl,
  decodeChallenge,
  encodeChallenge,
  extractChallengeFromHash,
} from './utils/challengeCodec'
import {
  cgCanShowMidgameAd,
  cgCreateInviteLink,
  cgGetInviteParam,
  cgHappytime,
  cgRequestMidgameAd,
  cgRequestRewardedAd,
  getCrazyGamesStatus,
  initCrazyGamesSdk,
} from './utils/crazyGames'
import type { CrazyGamesStatus } from './utils/crazyGames'
import { buildRoomInviteUrl, extractRoomFromHash } from './utils/roomLink'
import {
  createEmptyTrackStars,
  getBetterMedal,
  getLatestUnlockedTrackId,
  getMedalBonus,
  getTotalStarCount,
  hydrateSaveFromCrazyData,
  loadGhostRecording,
  loadSaveData,
  MAX_TOTAL_STARS,
  sanitizeRacerName,
  STAR_FIRST_TIME_BONUS,
  writeSaveData,
} from './utils/storage'

type UiOverlay = 'NONE' | 'TRACKS' | 'GARAGE' | 'MULTIPLAYER' | 'DAILY'

function getMultiplayerPlacementReward(rank: number | null): number {
  switch (rank) {
    case 1:
      return 60
    case 2:
      return 40
    case 3:
      return 25
    case 4:
      return 15
    default:
      return 15
  }
}

function getAiPlacementBonus(rank: number | null): number {
  switch (rank) {
    case 1:
      return 50
    case 2:
      return 35
    case 3:
      return 20
    case 4:
      return 10
    default:
      return 0
  }
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0
  )
}

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<GameEngine | null>(null)
  const feedbackIdRef = useRef(0)
  const feedbackTimersRef = useRef<number[]>([])
  const lastFinishedRecordingRef = useRef<GhostRecording | null>(null)
  const singlePlayerCompletionsRef = useRef(0)
  const pendingMidgameAdRef = useRef(false)
  const adBusyRef = useRef(false)

  const [saveData, setSaveData] = useState<SaveData>(loadSaveData)
  const [cgStatus, setCgStatus] = useState<CrazyGamesStatus>(getCrazyGamesStatus)
  const [isRewardedAdBusy, setIsRewardedAdBusy] = useState(false)
  const [activeTrackId, setActiveTrackId] = useState<string>(() =>
    getLatestUnlockedTrackId(saveData),
  )
  const [singlePlayerMode, setSinglePlayerMode] = useState<SinglePlayerMode>('RACE')
  const [uiOverlay, setUiOverlay] = useState<UiOverlay>('NONE')
  const [previewCarId, setPreviewCarId] = useState<CarId>(saveData.selectedCarId)
  const [incomingChallenge, setIncomingChallenge] = useState<GhostRecording | null>(null)
  const [activeChallenge, setActiveChallenge] = useState<GhostRecording | null>(null)
  const [shareToast, setShareToast] = useState<string | null>(null)
  const [sharedChallengeUrl, setSharedChallengeUrl] = useState<string | null>(null)
  const [sharedInviteUrl, setSharedInviteUrl] = useState<string | null>(null)
  const [isCreatingRoom, setIsCreatingRoom] = useState(false)
  const [isJoiningRoom, setIsJoiningRoom] = useState(false)
  const [mpRewardCoins, setMpRewardCoins] = useState<number>(60)
  const shareToastTimerRef = useRef<number | null>(null)

  const [telemetry, setTelemetry] = useState<HudTelemetry>(() => ({
    phase: 'TITLE',
    trackId: COASTAL_VIADUCT_TRACK.id,
    trackName: COASTAL_VIADUCT_TRACK.name,
    activeSurface: COASTAL_VIADUCT_TRACK.primarySurface,
    handlingMode: saveData.handlingMode,
    singlePlayerMode: 'RACE',
    selectedCarId: saveData.selectedCarId,
    elapsedTime: 0,
    finishTime: null,
    speedKmh: 0,
    boostCharge: 0,
    isBoosting: false,
    speedLinesActive: false,
    isDrifting: false,
    driftCombo: 0,
    progress: 0,
    isRespawning: false,
    conesHit: 0,
    totalCones: COASTAL_VIADUCT_TRACK.cones.length,
    coinsCollected: 0,
    totalCoinsInTrack: COASTAL_VIADUCT_TRACK.coins.length,
    medalTimes: COASTAL_VIADUCT_TRACK.medalTimes,
    countdownText: null,
    combo: {
      unbankedPoints: 0,
      multiplier: 1,
      graceRatio: 0,
      totalBankedScore: 0,
      comboCoinsEarned: 0,
      active: false,
    },
    isAiRaceActive: false,
    raceStandings: [],
    localRaceRank: 1,
    isMuted: false,
    audioState: 'uninitialized',
    isPaused: false,
    multiplayerMenuOpen: false,
    ghostEnabled: saveData.ghostEnabled,
    hasActiveGhost: false,
    splitDelta: null,
    showOnboardingHint: !saveData.hasCompletedOnboarding,
    endless: null,
    multiplayer: null,
  }))

  const [finishResult, setFinishResult] = useState<{
    medal: MedalTier
    isNewBest: boolean
    isEndless: boolean
    endlessCheckpoints: number
    isNewBestEndless: boolean
    unlockedNextTrackId: string | null
    hasShareableGhost: boolean
    comboScore: number
    comboCoins: number
    aiPlacementRank: number | null
    aiCoins: number
    trackStars: TrackStarsEntry
    newlyEarnedStars: TrackStarKey[]
    starCoins: number
    hasDoubledCoins: boolean
  }>({
    medal: 'NONE',
    isNewBest: false,
    isEndless: false,
    endlessCheckpoints: 0,
    isNewBestEndless: false,
    unlockedNextTrackId: null,
    hasShareableGhost: false,
    comboScore: 0,
    comboCoins: 0,
    aiPlacementRank: null,
    aiCoins: 0,
    trackStars: createEmptyTrackStars(),
    newlyEarnedStars: [],
    starCoins: 0,
    hasDoubledCoins: false,
  })

  const [feedbacks, setFeedbacks] = useState<HudFeedbackEvent[]>([])
  const [isTouchDevice] = useState<boolean>(detectTouchDevice)
  const [showTouchArrows, setShowTouchArrows] = useState<boolean>(false)
  const [inputManager, setInputManager] = useState<InputManager | null>(null)

  const showShareToast = useCallback((msg: string) => {
    setShareToast(msg)
    if (shareToastTimerRef.current !== null) {
      window.clearTimeout(shareToastTimerRef.current)
    }
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareToast(null)
      shareToastTimerRef.current = null
    }, 2600)
  }, [])

  const pushFeedback = useCallback((label: string, tone: HudFeedbackTone) => {
    const id = ++feedbackIdRef.current
    setFeedbacks((prev) => [...prev.slice(-2), { id, label, tone }])
    const timer = window.setTimeout(() => {
      setFeedbacks((prev) => prev.filter((item) => item.id !== id))
      feedbackTimersRef.current = feedbackTimersRef.current.filter(
        (t) => t !== timer,
      )
    }, 750)
    feedbackTimersRef.current.push(timer)
  }, [])

  const handleRaceFinished = useCallback(
    (info: {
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
    }) => {
      lastFinishedRecordingRef.current = info.recording
      if (info.multiplayerRank === null) {
        singlePlayerCompletionsRef.current += 1
        if (cgCanShowMidgameAd(singlePlayerCompletionsRef.current)) {
          pendingMidgameAdRef.current = true
        }
      }
      setSaveData((rawPrev) => {
        const prev = syncDailyState(rawPrev)

        if (info.isEndless) {
          const endlessCoins =
            info.endlessCheckpoints * 10 + info.comboCoins + info.coinsCollected
          const isNewBestEndless =
            info.endlessCheckpoints > prev.endlessBestCheckpoints ||
            info.comboScore > prev.endlessBestScore
          const nextEndlessBestScore = Math.max(prev.endlessBestScore, info.comboScore)
          const nextEndlessBestCheckpoints = Math.max(
            prev.endlessBestCheckpoints,
            info.endlessCheckpoints,
          )
          engineRef.current?.setEndlessRecords(
            nextEndlessBestScore,
            nextEndlessBestCheckpoints,
          )
          if (isNewBestEndless || info.endlessCheckpoints >= 4) {
            cgHappytime()
          }

          const { nextRecord } = applyRunProgressToMissions(prev.dailyMissions, {
            isEndless: true,
            isMultiplayer: false,
            driftScoreBanked: info.comboScore,
            propsSmashed: info.propsSmashed,
            boostPadsHit: info.boostPadsHit,
            wonAiRace: false,
            maxComboMultiplier: info.maxComboMultiplier,
            endlessCheckpointsCleared: info.endlessCheckpoints,
            overtakesCount: 0,
          })

          const nextSave: SaveData = {
            ...prev,
            totalCoins: prev.totalCoins + endlessCoins,
            dailyMissions: nextRecord,
            endlessBestScore: nextEndlessBestScore,
            endlessBestCheckpoints: nextEndlessBestCheckpoints,
            totalRacesCompleted: prev.totalRacesCompleted + 1,
          }
          writeSaveData(nextSave)
          setFinishResult({
            medal: 'NONE',
            isNewBest: false,
            isEndless: true,
            endlessCheckpoints: info.endlessCheckpoints,
            isNewBestEndless,
            unlockedNextTrackId: null,
            hasShareableGhost: false,
            comboScore: info.comboScore,
            comboCoins: info.comboCoins,
            aiPlacementRank: null,
            aiCoins: 0,
            trackStars: prev.trackStars[info.trackId] ?? createEmptyTrackStars(),
            newlyEarnedStars: [],
            starCoins: 0,
            hasDoubledCoins: false,
          })
          return nextSave
        }

        const prevBest = prev.bestTimes[info.trackId]
        const isNewBest = prevBest === undefined || info.finishTime < prevBest
        const nextBestTime = isNewBest ? info.finishTime : prevBest
        const nextMedal = getBetterMedal(prev.bestMedals[info.trackId], info.medal)

        const aiCoins =
          info.multiplayerRank === null
            ? getAiPlacementBonus(info.aiPlacementRank)
            : 0

        const prevStars = prev.trackStars[info.trackId] ?? createEmptyTrackStars()
        let nextTrackStarsMap = prev.trackStars
        let updatedStarsForTrack = prevStars
        const newlyEarnedStars: TrackStarKey[] = []
        let starCoins = 0
        let nextGoldFinishUnlocked = prev.goldFinishUnlocked
        const nextUnlockedPaints = new Set<PaintId>(prev.unlockedPaints)

        if (info.multiplayerRank === null) {
          const trackDef = getTrackById(info.trackId)
          const earnedWinner = info.aiPlacementRank === 1
          const earnedDriftMaster = info.comboScore >= trackDef.driftMasterScore
          const earnedGoldTime = info.medal === 'GOLD'

          if (earnedWinner && !prevStars.winner) newlyEarnedStars.push('winner')
          if (earnedDriftMaster && !prevStars.driftMaster) {
            newlyEarnedStars.push('driftMaster')
          }
          if (earnedGoldTime && !prevStars.goldTime) newlyEarnedStars.push('goldTime')

          updatedStarsForTrack = {
            winner: prevStars.winner || earnedWinner,
            driftMaster: prevStars.driftMaster || earnedDriftMaster,
            goldTime: prevStars.goldTime || earnedGoldTime,
          }
          nextTrackStarsMap = {
            ...prev.trackStars,
            [info.trackId]: updatedStarsForTrack,
          }
          starCoins = newlyEarnedStars.length * STAR_FIRST_TIME_BONUS
          if (getTotalStarCount(nextTrackStarsMap) >= MAX_TOTAL_STARS) {
            nextGoldFinishUnlocked = true
            nextUnlockedPaints.add('apex-gold')
          }
          if (newlyEarnedStars.length > 0) {
            engineRef.current?.playStarStampSound()
          }
          if (info.aiPlacementRank === 1 || newlyEarnedStars.length > 0) {
            cgHappytime()
          }
        }

        const reward =
          info.multiplayerRank !== null
            ? getMultiplayerPlacementReward(info.multiplayerRank)
            : info.coinsCollected +
              getMedalBonus(info.medal) +
              info.comboCoins +
              aiCoins +
              starCoins

        if (info.multiplayerRank !== null) {
          setMpRewardCoins(reward)
        }

        const unlockedSet = new Set(prev.unlockedTrackIds)
        let unlockedNextTrackId: string | null = null
        if (
          info.multiplayerRank === null &&
          info.aiPlacementRank !== null &&
          info.aiPlacementRank <= 2
        ) {
          for (const t of TRACKS) {
            if (t.unlocksAfterTrackId === info.trackId && !unlockedSet.has(t.id)) {
              unlockedSet.add(t.id)
              unlockedNextTrackId = t.id
              setActiveTrackId(t.id)
              engineRef.current?.playStarStampSound()
              cgHappytime()
            }
          }
        }

        const { nextRecord } = applyRunProgressToMissions(prev.dailyMissions, {
          isEndless: false,
          isMultiplayer: info.multiplayerRank !== null,
          driftScoreBanked: info.comboScore,
          propsSmashed: info.propsSmashed,
          boostPadsHit: info.boostPadsHit,
          wonAiRace: info.aiPlacementRank === 1 || info.multiplayerRank === 1,
          maxComboMultiplier: info.maxComboMultiplier,
          endlessCheckpointsCleared: 0,
          overtakesCount: info.overtakesCount,
        })

        const nextSave: SaveData = {
          ...prev,
          totalCoins: prev.totalCoins + reward,
          bestTimes: { ...prev.bestTimes, [info.trackId]: nextBestTime },
          bestMedals: { ...prev.bestMedals, [info.trackId]: nextMedal },
          unlockedTrackIds: Array.from(unlockedSet),
          trackStars: nextTrackStarsMap,
          goldFinishUnlocked: nextGoldFinishUnlocked,
          unlockedPaints: Array.from(nextUnlockedPaints),
          dailyMissions: nextRecord,
          totalRacesCompleted: prev.totalRacesCompleted + 1,
        }
        writeSaveData(nextSave)
        setFinishResult({
          medal: info.medal,
          isNewBest,
          isEndless: false,
          endlessCheckpoints: 0,
          isNewBestEndless: false,
          unlockedNextTrackId,
          hasShareableGhost: info.recording.frames.length >= 2,
          comboScore: info.comboScore,
          comboCoins: info.comboCoins,
          aiPlacementRank: info.aiPlacementRank,
          aiCoins,
          trackStars: updatedStarsForTrack,
          newlyEarnedStars,
          starCoins,
          hasDoubledCoins: false,
        })
        return nextSave
      })
    },
    [],
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const initialSave = loadSaveData()
    const initialLatestTrack = getLatestUnlockedTrackId(initialSave)
    const engine = new GameEngine(
      container,
      {
        onTelemetry: (next) => {
          setTelemetry(next)
        },
        onFeedback: (label, tone) => {
          pushFeedback(label, tone)
        },
        onOnboardingCompleted: () => {
          setSaveData((prev) => {
            if (prev.hasCompletedOnboarding) return prev
            const next: SaveData = { ...prev, hasCompletedOnboarding: true }
            writeSaveData(next)
            return next
          })
        },
        onRaceFinished: handleRaceFinished,
      },
      initialLatestTrack,
      initialSave.selectedCarId,
      initialSave.handlingMode,
      initialSave.racerName,
      initialSave.ghostEnabled,
      initialSave.upgrades,
      initialSave.equippedPaint,
      initialSave.useProSpec,
      initialSave.hasCompletedOnboarding,
      initialSave.endlessBestScore,
      initialSave.endlessBestCheckpoints,
    )
    engineRef.current = engine
    setInputManager(engine.inputManager)

    const initialRoomCode = extractRoomFromHash(window.location.hash)
    if (initialRoomCode) {
      setUiOverlay('MULTIPLAYER')
      setIsJoiningRoom(true)
      void engine.joinMultiplayerRoom(initialRoomCode).finally(() => {
        setIsJoiningRoom(false)
      })
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      )
    }

    let cancelled = false
    void initCrazyGamesSdk().then(async (nextCg) => {
      if (cancelled) return
      setCgStatus(nextCg)
      if (!nextCg.isCrazyGamesEnv) return

      const hydrated = hydrateSaveFromCrazyData()
      if (hydrated) {
        const latestHydratedTrack = getLatestUnlockedTrackId(hydrated)
        setSaveData(hydrated)
        setActiveTrackId(latestHydratedTrack)
        setPreviewCarId(hydrated.selectedCarId)
        engine.loadTrack(latestHydratedTrack)
        engine.setCar(hydrated.selectedCarId, hydrated.equippedPaint, hydrated.useProSpec)
        engine.setCarUpgrades(hydrated.upgrades)
        engine.setHandlingMode(hydrated.handlingMode)
        engine.setRacerName(hydrated.racerName)
        engine.setGhostEnabled(hydrated.ghostEnabled)
        engine.setOnboardingCompleted(hydrated.hasCompletedOnboarding)
        engine.setEndlessRecords(
          hydrated.endlessBestScore,
          hydrated.endlessBestCheckpoints,
        )
      }

      const cgRoom = cgGetInviteParam('room')
      if (cgRoom && /^[A-Z0-9]{4}$/i.test(cgRoom) && !initialRoomCode) {
        setUiOverlay('MULTIPLAYER')
        setIsJoiningRoom(true)
        await engine.joinMultiplayerRoom(cgRoom.toUpperCase())
        if (!cancelled) {
          setIsJoiningRoom(false)
        }
        return
      }

      const cgChallenge = cgGetInviteParam('challenge')
      if (cgChallenge && !extractChallengeFromHash(window.location.hash)) {
        const decoded = await decodeChallenge(cgChallenge)
        if (!cancelled && decoded) {
          setIncomingChallenge(decoded)
        }
      }
    })

    return () => {
      cancelled = true
      setInputManager(null)
      engineRef.current = null
      engine.dispose()
      for (const t of feedbackTimersRef.current) {
        window.clearTimeout(t)
      }
      feedbackTimersRef.current = []
      if (shareToastTimerRef.current !== null) {
        window.clearTimeout(shareToastTimerRef.current)
      }
    }
  }, [pushFeedback, handleRaceFinished])

  // Parse incoming #challenge=... or #room=... links on load & hashchange
  useEffect(() => {
    let active = true
    const parseHash = async () => {
      const roomCode = extractRoomFromHash(window.location.hash)
      if (roomCode && engineRef.current) {
        setIncomingChallenge(null)
        setSharedInviteUrl(null)
        setUiOverlay('MULTIPLAYER')
        setIsJoiningRoom(true)
        await engineRef.current.joinMultiplayerRoom(roomCode)
        if (active) {
          setIsJoiningRoom(false)
        }
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}`,
        )
        return
      }

      const token = extractChallengeFromHash(window.location.hash)
      if (!token) return
      const decoded = await decodeChallenge(token)
      if (active && decoded) {
        setIncomingChallenge(decoded)
      }
    }
    void parseHash()
    const onHashChange = () => {
      void parseHash()
    }
    window.addEventListener('hashchange', onHashChange)
    return () => {
      active = false
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [])

  const handleSelectSinglePlayerMode = useCallback((mode: SinglePlayerMode) => {
    setSinglePlayerMode(mode)
    engineRef.current?.setSinglePlayerMode(mode)
  }, [])

  const handlePlay = useCallback(() => {
    setSharedChallengeUrl(null)
    setActiveChallenge(null)
    engineRef.current?.setChallengeGhost(null)
    engineRef.current?.setSinglePlayerMode(singlePlayerMode)
    setUiOverlay('NONE')
    setFeedbacks([])
    engineRef.current?.startRace(activeTrackId)
  }, [activeTrackId, singlePlayerMode])

  const handleSelectAndPlayTrack = useCallback(
    (trackId: string) => {
      setSharedChallengeUrl(null)
      setActiveChallenge(null)
      engineRef.current?.setChallengeGhost(null)
      engineRef.current?.setSinglePlayerMode(singlePlayerMode)
      setActiveTrackId(trackId)
      setUiOverlay('NONE')
      setFeedbacks([])
      engineRef.current?.startRace(trackId)
    },
    [singlePlayerMode],
  )

  const handleAcceptChallenge = useCallback(() => {
    if (!incomingChallenge) return
    const challenge = incomingChallenge
    setIncomingChallenge(null)
    setActiveChallenge(challenge)
    setSinglePlayerMode('TIME_TRIAL')
    setActiveTrackId(challenge.trackId)
    setUiOverlay('NONE')
    setFeedbacks([])
    engineRef.current?.setSinglePlayerMode('TIME_TRIAL')
    engineRef.current?.setChallengeGhost(challenge)
    engineRef.current?.startRace(challenge.trackId)
    if (window.location.hash.startsWith('#challenge=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    }
  }, [incomingChallenge])

  const handleDismissChallenge = useCallback(() => {
    setIncomingChallenge(null)
    if (window.location.hash.startsWith('#challenge=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    }
  }, [])

  const shareRecording = useCallback(
    async (recording: GhostRecording) => {
      try {
        const encoded = await encodeChallenge(recording)
        const url = buildChallengeUrl(encoded)
        setSharedChallengeUrl(url)
        const shareText = `Beat my ${recording.trackId.replace(/-/g, ' ').toUpperCase()} ghost in APEX DRIFT!`

        if (navigator.share && isTouchDevice) {
          try {
            await navigator.share({
              title: 'APEX DRIFT Challenge',
              text: shareText,
              url,
            })
            showShareToast('CHALLENGE SHARED!')
            return
          } catch {
            // Fall through to clipboard copy if user cancelled native sheet
          }
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(url)
            showShareToast('LINK COPIED! SEND TO A FRIEND')
            return
          } catch {
            // Clipboard permission denied in sandboxed contexts; fall through to execCommand/input
          }
        }

        // Legacy execCommand copy fallback + visible link pill
        const ta = document.createElement('textarea')
        ta.value = url
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        let copied = false
        try {
          copied = document.execCommand('copy')
        } catch {
          copied = false
        }
        document.body.removeChild(ta)
        showShareToast(
          copied ? 'LINK COPIED! SEND TO A FRIEND' : 'CHALLENGE LINK READY!',
        )
      } catch {
        showShareToast('COULD NOT GENERATE LINK')
      }
    },
    [isTouchDevice, showShareToast],
  )

  const handleShareFinishChallenge = useCallback(() => {
    const rec =
      lastFinishedRecordingRef.current ?? loadGhostRecording(telemetry.trackId)
    if (rec) {
      void shareRecording(rec)
    }
  }, [shareRecording, telemetry.trackId])

  const handleShareTrackChallenge = useCallback(
    (trackId: string) => {
      const rec = loadGhostRecording(trackId)
      if (rec) {
        void shareRecording(rec)
      }
    },
    [shareRecording],
  )

  const maybeShowMidgameAd = useCallback(async () => {
    if (
      !pendingMidgameAdRef.current ||
      !cgStatus.isCrazyGamesEnv ||
      cgStatus.hasAdblock ||
      adBusyRef.current
    ) {
      return
    }
    pendingMidgameAdRef.current = false
    adBusyRef.current = true
    try {
      await cgRequestMidgameAd(
        () => engineRef.current?.setAdPaused(true),
        () => engineRef.current?.setAdPaused(false),
        singlePlayerCompletionsRef.current,
      )
    } finally {
      adBusyRef.current = false
    }
  }, [cgStatus.hasAdblock, cgStatus.isCrazyGamesEnv])

  const handleWatchRewardedAd = useCallback(async () => {
    if (adBusyRef.current || isRewardedAdBusy) return
    adBusyRef.current = true
    setIsRewardedAdBusy(true)
    try {
      const rewarded = await cgRequestRewardedAd(
        () => engineRef.current?.setAdPaused(true),
        () => engineRef.current?.setAdPaused(false),
      )
      if (rewarded) {
        setSaveData((prev) => {
          const next: SaveData = {
            ...prev,
            totalCoins: prev.totalCoins + 50,
          }
          writeSaveData(next)
          return next
        })
        showShareToast('+50 COINS AWARDED!')
      } else {
        showShareToast('AD UNAVAILABLE RIGHT NOW')
      }
    } finally {
      adBusyRef.current = false
      setIsRewardedAdBusy(false)
    }
  }, [isRewardedAdBusy, showShareToast])

  const handleDoubleCoinsRewarded = useCallback(
    async (baseCoins: number) => {
      if (
        adBusyRef.current ||
        isRewardedAdBusy ||
        finishResult.hasDoubledCoins ||
        baseCoins <= 0
      ) {
        return
      }
      adBusyRef.current = true
      setIsRewardedAdBusy(true)
      try {
        const rewarded = await cgRequestRewardedAd(
          () => engineRef.current?.setAdPaused(true),
          () => engineRef.current?.setAdPaused(false),
        )
        if (rewarded) {
          setSaveData((prev) => {
            const next: SaveData = {
              ...prev,
              totalCoins: prev.totalCoins + baseCoins,
            }
            writeSaveData(next)
            return next
          })
          setFinishResult((prev) => ({ ...prev, hasDoubledCoins: true }))
          engineRef.current?.playStarStampSound()
          cgHappytime()
          showShareToast(`2X COINS! +${baseCoins} AWARDED`)
        } else {
          showShareToast('AD UNAVAILABLE RIGHT NOW')
        }
      } finally {
        adBusyRef.current = false
        setIsRewardedAdBusy(false)
      }
    },
    [finishResult.hasDoubledCoins, isRewardedAdBusy, showShareToast],
  )

  const handleNextTrack = useCallback(
    async (nextTrackId: string) => {
      if (adBusyRef.current) return
      await maybeShowMidgameAd()
      setActiveChallenge(null)
      engineRef.current?.setChallengeGhost(null)
      engineRef.current?.setSinglePlayerMode(singlePlayerMode)
      setSaveData((prev) => {
        const unlockedSet = new Set(prev.unlockedTrackIds)
        unlockedSet.add(nextTrackId)
        const nextSave: SaveData = {
          ...prev,
          unlockedTrackIds: Array.from(unlockedSet),
        }
        writeSaveData(nextSave)
        return nextSave
      })
      setActiveTrackId(nextTrackId)
      setUiOverlay('NONE')
      setFeedbacks([])
      engineRef.current?.startRace(nextTrackId)
    },
    [maybeShowMidgameAd, singlePlayerMode],
  )

  const handleRestart = useCallback(async () => {
    if (adBusyRef.current) return
    if (!telemetry.multiplayer?.roomCode && telemetry.phase === 'FINISHED') {
      await maybeShowMidgameAd()
    }
    if (!telemetry.multiplayer?.roomCode) {
      engineRef.current?.setSinglePlayerMode(
        activeChallenge ? 'TIME_TRIAL' : singlePlayerMode,
      )
    }
    setSharedChallengeUrl(null)
    setFeedbacks([])
    engineRef.current?.restartRace()
  }, [
    activeChallenge,
    maybeShowMidgameAd,
    singlePlayerMode,
    telemetry.multiplayer?.roomCode,
    telemetry.phase,
  ])

  const handleBackToMenu = useCallback(() => {
    setSharedChallengeUrl(null)
    if (activeChallenge) {
      setSinglePlayerMode('RACE')
      engineRef.current?.setSinglePlayerMode('RACE')
    }
    setActiveChallenge(null)
    engineRef.current?.setChallengeGhost(null)
    setUiOverlay('NONE')
    setFeedbacks([])
    engineRef.current?.setCar(saveData.selectedCarId)
    engineRef.current?.enterTitleScreen()
  }, [activeChallenge, saveData.selectedCarId])

  const handleOpenTracks = useCallback(() => {
    setSharedChallengeUrl(null)
    setUiOverlay('TRACKS')
  }, [])

  const handleOpenMultiplayer = useCallback(() => {
    setSharedChallengeUrl(null)
    setSharedInviteUrl(null)
    engineRef.current?.clearMultiplayerError()
    setUiOverlay('MULTIPLAYER')
  }, [])

  const handleCreateRoom = useCallback(async () => {
    if (!engineRef.current) return
    setSharedInviteUrl(null)
    setIsCreatingRoom(true)
    try {
      await engineRef.current.createMultiplayerRoom()
    } finally {
      setIsCreatingRoom(false)
    }
  }, [])

  const handleJoinRoom = useCallback(async (code: string) => {
    if (!engineRef.current) return
    setSharedInviteUrl(null)
    setIsJoiningRoom(true)
    try {
      await engineRef.current.joinMultiplayerRoom(code)
    } finally {
      setIsJoiningRoom(false)
    }
  }, [])

  const handleLeaveMultiplayerRoom = useCallback(async () => {
    setSharedInviteUrl(null)
    setUiOverlay('NONE')
    setFeedbacks([])
    await engineRef.current?.leaveMultiplayerRoom()
    engineRef.current?.enterTitleScreen()
  }, [])

  const handleCopyRoomInvite = useCallback(
    async (roomCode: string) => {
      if (cgStatus.isCrazyGamesEnv) {
        const cgUrl = cgCreateInviteLink({ room: roomCode })
        if (!cgUrl) {
          showShareToast(`ROOM CODE: ${roomCode}`)
          return
        }
        setSharedInviteUrl(cgUrl)
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(cgUrl)
            showShareToast('INVITE LINK COPIED!')
            return
          } catch {
            // Fall through to execCommand fallback
          }
        }
        const ta = document.createElement('textarea')
        ta.value = cgUrl
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        let copied = false
        try {
          copied = document.execCommand('copy')
        } catch {
          copied = false
        }
        document.body.removeChild(ta)
        showShareToast(copied ? 'INVITE LINK COPIED!' : 'INVITE LINK READY!')
        return
      }

      const url = buildRoomInviteUrl(roomCode)
      setSharedInviteUrl(url)
      if (navigator.share && isTouchDevice) {
        try {
          await navigator.share({
            title: `APEX DRIFT Room ${roomCode}`,
            text: `Join my APEX DRIFT live race! Room: ${roomCode}`,
            url,
          })
          showShareToast('INVITE LINK SHARED!')
          return
        } catch {
          // Fall through to clipboard copy
        }
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(url)
          showShareToast('INVITE LINK COPIED!')
          return
        } catch {
          // Fall through to execCommand fallback
        }
      }

      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      let copied = false
      try {
        copied = document.execCommand('copy')
      } catch {
        copied = false
      }
      document.body.removeChild(ta)
      showShareToast(copied ? 'INVITE LINK COPIED!' : 'INVITE LINK READY!')
    },
    [cgStatus.isCrazyGamesEnv, isTouchDevice, showShareToast],
  )

  const handleSelectMultiplayerTrack = useCallback((trackId: string) => {
    setActiveTrackId(trackId)
    engineRef.current?.setMultiplayerTrack(trackId)
  }, [])

  const handleStartMultiplayerRace = useCallback(() => {
    setSharedInviteUrl(null)
    setFeedbacks([])
    engineRef.current?.startMultiplayerRace()
  }, [])

  const handleBackToLobby = useCallback(() => {
    setFeedbacks([])
    setUiOverlay('MULTIPLAYER')
    engineRef.current?.returnMultiplayerToLobby()
  }, [])

  const handleOpenGarage = useCallback(() => {
    setPreviewCarId(saveData.selectedCarId)
    setUiOverlay('GARAGE')
    engineRef.current?.enterGarage()
  }, [saveData.selectedCarId])

  const handleCloseGarage = useCallback(() => {
    setUiOverlay('NONE')
    engineRef.current?.setCar(
      saveData.selectedCarId,
      saveData.equippedPaint,
      saveData.useProSpec,
    )
    engineRef.current?.enterTitleScreen()
  }, [saveData.selectedCarId, saveData.equippedPaint, saveData.useProSpec])

  const handlePreviewCar = useCallback(
    (carId: CarId) => {
      setPreviewCarId(carId)
      engineRef.current?.setCar(carId, saveData.equippedPaint, saveData.useProSpec)
    },
    [saveData.equippedPaint, saveData.useProSpec],
  )

  const handleEquipCar = useCallback(
    (carId: CarId) => {
      setSaveData((prev) => {
        const next: SaveData = { ...prev, selectedCarId: carId }
        writeSaveData(next)
        return next
      })
      engineRef.current?.setCar(carId, saveData.equippedPaint, saveData.useProSpec)
    },
    [saveData.equippedPaint, saveData.useProSpec],
  )

  const handleUnlockCar = useCallback(
    (carId: CarId, cost: number) => {
      let unlocked = false
      setSaveData((prev) => {
        if (prev.totalCoins < cost || prev.unlockedCarIds.includes(carId)) {
          return prev
        }
        unlocked = true
        const next: SaveData = {
          ...prev,
          totalCoins: prev.totalCoins - cost,
          unlockedCarIds: [...prev.unlockedCarIds, carId],
          selectedCarId: carId,
        }
        writeSaveData(next)
        return next
      })
      engineRef.current?.setCar(carId, saveData.equippedPaint, saveData.useProSpec)
      if (unlocked) {
        engineRef.current?.playGarageUpgradeJuice()
        cgHappytime()
      }
    },
    [saveData.equippedPaint, saveData.useProSpec],
  )

  const handleUpgradeCar = useCallback(
    (carId: CarId, category: UpgradeCategory, cost: number) => {
      let upgradedUpgrades: SaveData['upgrades'] | null = null
      setSaveData((prev) => {
        if (!prev.unlockedCarIds.includes(carId) || prev.totalCoins < cost) {
          return prev
        }
        const currentCarUpgrades = prev.upgrades[carId] ?? createStockUpgrades()
        const currentLvl = currentCarUpgrades[category]
        if (currentLvl >= MAX_UPGRADE_LEVEL) return prev

        const nextUpgrades = {
          ...prev.upgrades,
          [carId]: {
            ...currentCarUpgrades,
            [category]: currentLvl + 1,
          },
        }
        upgradedUpgrades = nextUpgrades
        const next: SaveData = {
          ...prev,
          totalCoins: prev.totalCoins - cost,
          upgrades: nextUpgrades,
        }
        writeSaveData(next)
        return next
      })
      if (upgradedUpgrades) {
        engineRef.current?.setCarUpgrades(upgradedUpgrades)
        engineRef.current?.playGarageUpgradeJuice()
        cgHappytime()
      }
    },
    [],
  )

  const handleSelectPaint = useCallback((paintId: PaintId) => {
    setSaveData((prev) => {
      if (!prev.unlockedPaints.includes(paintId)) return prev
      const next: SaveData = {
        ...prev,
        equippedPaint: paintId,
        useGoldFinish: paintId === 'apex-gold',
      }
      writeSaveData(next)
      engineRef.current?.setPaintAndProSpec(paintId, next.useProSpec)
      return next
    })
    engineRef.current?.playGarageUpgradeJuice()
  }, [])

  const handleToggleProSpec = useCallback(() => {
    setSaveData((prev) => {
      if (!prev.proSpecUnlocked) return prev
      const nextPro = !prev.useProSpec
      const next: SaveData = { ...prev, useProSpec: nextPro }
      writeSaveData(next)
      engineRef.current?.setPaintAndProSpec(next.equippedPaint, nextPro)
      return next
    })
    engineRef.current?.playGarageUpgradeJuice()
  }, [])

  const handleOpenDaily = useCallback(() => {
    setSaveData((prev) => syncDailyState(prev))
    setUiOverlay('DAILY')
  }, [])

  const handleClaimDailyStreak = useCallback(() => {
    let claimedMsg: string | null = null
    setSaveData((prev) => {
      const { nextSave, reward } = applyDailyStreakClaim(prev)
      if (!reward) return prev
      claimedMsg = `DAY ${prev.dailyStreak} CLAIMED: ${reward.fullLabel}!`
      writeSaveData(nextSave)
      engineRef.current?.setPaintAndProSpec(
        nextSave.equippedPaint,
        nextSave.useProSpec,
      )
      return nextSave
    })
    if (claimedMsg) {
      engineRef.current?.playStarStampSound()
      cgHappytime()
      showShareToast(claimedMsg)
    }
  }, [showShareToast])

  const handleClaimMission = useCallback(
    (missionId: DailyMissionMetric) => {
      let claimedCoins = 0
      setSaveData((rawPrev) => {
        const prev = syncDailyState(rawPrev)
        const target = prev.dailyMissions.missions.find((m) => m.id === missionId)
        if (!target || target.claimed || target.progress < target.target) {
          return prev
        }
        claimedCoins = target.rewardCoins
        const nextMissions = prev.dailyMissions.missions.map((m) =>
          m.id === missionId ? { ...m, claimed: true } : m,
        )
        const next: SaveData = {
          ...prev,
          totalCoins: prev.totalCoins + target.rewardCoins,
          dailyMissions: {
            ...prev.dailyMissions,
            missions: nextMissions,
          },
        }
        writeSaveData(next)
        return next
      })
      if (claimedCoins > 0) {
        engineRef.current?.playGarageUpgradeJuice()
        cgHappytime()
        showShareToast(`MISSION COMPLETE! +${claimedCoins} COINS`)
      }
    },
    [showShareToast],
  )

  const handleClaimDailyChest = useCallback(() => {
    let didClaim = false
    setSaveData((rawPrev) => {
      const prev = syncDailyState(rawPrev)
      if (!isDailyChestReady(prev.dailyMissions)) return prev
      didClaim = true
      const next: SaveData = {
        ...prev,
        totalCoins: prev.totalCoins + DAILY_CHEST_BONUS,
        dailyMissions: {
          ...prev.dailyMissions,
          chestClaimed: true,
        },
      }
      writeSaveData(next)
      return next
    })
    if (didClaim) {
      engineRef.current?.playStarStampSound()
      cgHappytime()
      showShareToast(`DAILY CHEST OPENED! +${DAILY_CHEST_BONUS} COINS!`)
    }
  }, [showShareToast])

  const handleUnlockTrack = useCallback((trackId: string, cost: number) => {
    setSaveData((prev) => {
      if (prev.totalCoins < cost || prev.unlockedTrackIds.includes(trackId)) {
        return prev
      }
      const next: SaveData = {
        ...prev,
        totalCoins: prev.totalCoins - cost,
        unlockedTrackIds: [...prev.unlockedTrackIds, trackId],
      }
      writeSaveData(next)
      return next
    })
  }, [])

  const handleSelectMode = useCallback((mode: HandlingMode) => {
    setSaveData((prev) => {
      const next: SaveData = { ...prev, handlingMode: mode }
      writeSaveData(next)
      return next
    })
    engineRef.current?.setHandlingMode(mode)
  }, [])

  const handleChangeRacerName = useCallback((raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 12)
    const persisted = sanitizeRacerName(clean)
    setSaveData((prev) => {
      const next: SaveData = { ...prev, racerName: clean }
      writeSaveData({ ...next, racerName: persisted })
      return next
    })
    engineRef.current?.setRacerName(persisted)
  }, [])

  const handleToggleGhost = useCallback(() => {
    setSaveData((prev) => {
      const nextEnabled = !prev.ghostEnabled
      const next: SaveData = { ...prev, ghostEnabled: nextEnabled }
      writeSaveData(next)
      engineRef.current?.setGhostEnabled(nextEnabled)
      return next
    })
  }, [])

  const handlePause = useCallback(() => {
    engineRef.current?.setPaused(true)
  }, [])

  const handleResume = useCallback(() => {
    engineRef.current?.setPaused(false)
  }, [])

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute()
  }, [])

  const handleToggleTouchArrows = useCallback(() => {
    setShowTouchArrows((prev) => !prev)
  }, [])

  const isMultiplayerActive = Boolean(telemetry.multiplayer?.roomCode)
  const totalStars = getTotalStarCount(saveData.trackStars)
  const hasAffordableUpgradeOrCar = canAffordAnyUpgradeOrCar(saveData)

  const showMobileControls =
    Boolean(inputManager) &&
    telemetry.phase === 'RACING' &&
    !telemetry.isPaused &&
    !telemetry.multiplayerMenuOpen &&
    !telemetry.multiplayer?.countdownLocked &&
    (isTouchDevice || showTouchArrows)

  return (
    <div className="game-shell">
      <div ref={containerRef} className="game-canvas-host" />

      {shareToast && (
        <div className="share-toast" role="status">
          {shareToast}
        </div>
      )}

      {telemetry.phase === 'RACING' && (
        <HUD
          telemetry={telemetry}
          feedbacks={feedbacks}
          hasTouchControls={isTouchDevice || showTouchArrows}
          showTouchArrows={showTouchArrows}
          onRestart={handleRestart}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onToggleTouchArrows={handleToggleTouchArrows}
        />
      )}

      {showMobileControls && inputManager && (
        <MobileControls
          inputManager={inputManager}
          boostCharge={telemetry.boostCharge}
          isBoosting={telemetry.isBoosting}
          handlingMode={telemetry.handlingMode}
          showArrows={showTouchArrows}
        />
      )}

      {(telemetry.phase === 'RACING' &&
        (telemetry.isPaused || telemetry.multiplayerMenuOpen)) && (
        <PauseModal
          trackName={telemetry.trackName}
          ghostEnabled={telemetry.ghostEnabled}
          hasActiveGhost={telemetry.hasActiveGhost}
          handlingMode={telemetry.handlingMode}
          isMuted={telemetry.isMuted}
          isMultiplayer={isMultiplayerActive}
          onResume={handleResume}
          onRestart={handleRestart}
          onToggleGhost={handleToggleGhost}
          onSelectMode={handleSelectMode}
          onToggleMute={handleToggleMute}
          onMainMenu={isMultiplayerActive ? handleLeaveMultiplayerRoom : handleBackToMenu}
        />
      )}

      {telemetry.phase === 'TITLE' &&
        uiOverlay === 'NONE' &&
        !incomingChallenge &&
        !isMultiplayerActive && (
          <MainMenu
            activeTrackId={activeTrackId}
            selectedCarId={saveData.selectedCarId}
            handlingMode={saveData.handlingMode}
            singlePlayerMode={singlePlayerMode}
            saveData={saveData}
            racerName={saveData.racerName}
            totalCoins={saveData.totalCoins}
            totalStars={totalStars}
            hasAffordableUpgradeOrCar={hasAffordableUpgradeOrCar}
            isMuted={telemetry.isMuted}
            onPlay={handlePlay}
            onSelectSinglePlayerMode={handleSelectSinglePlayerMode}
            onOpenTracks={handleOpenTracks}
            onOpenGarage={handleOpenGarage}
            onOpenMultiplayer={handleOpenMultiplayer}
            onOpenDaily={handleOpenDaily}
            onClaimDailyStreak={handleClaimDailyStreak}
            onSelectMode={handleSelectMode}
            onChangeRacerName={handleChangeRacerName}
            onToggleMute={handleToggleMute}
          />
        )}

      {telemetry.phase === 'TITLE' &&
        (uiOverlay === 'MULTIPLAYER' || isMultiplayerActive) &&
        telemetry.multiplayer && (
          <MultiplayerLobby
            mp={telemetry.multiplayer}
            racerName={saveData.racerName}
            isCreating={isCreatingRoom}
            isJoining={isJoiningRoom}
            sharedInviteUrl={sharedInviteUrl}
            onChangeRacerName={handleChangeRacerName}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onCopyInvite={handleCopyRoomInvite}
            onSelectTrack={handleSelectMultiplayerTrack}
            onStartRace={handleStartMultiplayerRace}
            onLeaveRoom={handleLeaveMultiplayerRoom}
            onBackToMenu={handleBackToMenu}
          />
        )}

      {uiOverlay === 'TRACKS' && (
        <TrackSelect
          activeTrackId={activeTrackId}
          singlePlayerMode={singlePlayerMode}
          saveData={saveData}
          sharedChallengeUrl={sharedChallengeUrl}
          hideExternalChallengeShare={cgStatus.isCrazyGamesEnv}
          onSelectSinglePlayerMode={handleSelectSinglePlayerMode}
          onSelectAndPlay={handleSelectAndPlayTrack}
          onShareTrackChallenge={handleShareTrackChallenge}
          onUnlockTrack={handleUnlockTrack}
          onBack={() => {
            setSharedChallengeUrl(null)
            setUiOverlay('NONE')
          }}
        />
      )}

      {uiOverlay === 'DAILY' && (
        <DailyModal
          saveData={saveData}
          onClaimStreak={handleClaimDailyStreak}
          onClaimMission={handleClaimMission}
          onClaimChest={handleClaimDailyChest}
          onClose={() => setUiOverlay('NONE')}
        />
      )}

      {uiOverlay === 'GARAGE' && (
        <GarageModal
          previewCarId={previewCarId}
          saveData={saveData}
          canShowRewardedAd={cgStatus.isCrazyGamesEnv && !cgStatus.hasAdblock}
          isAdLoading={isRewardedAdBusy}
          onWatchRewardedAd={() => {
            void handleWatchRewardedAd()
          }}
          onPreviewCar={handlePreviewCar}
          onEquipCar={handleEquipCar}
          onUnlockCar={handleUnlockCar}
          onUpgradeCar={handleUpgradeCar}
          onSelectPaint={handleSelectPaint}
          onToggleProSpec={handleToggleProSpec}
          onBack={handleCloseGarage}
        />
      )}

      {telemetry.phase === 'FINISHED' && !isMultiplayerActive && (
        <FinishOverlay
          telemetry={telemetry}
          saveData={saveData}
          medal={finishResult.medal}
          isNewBest={finishResult.isNewBest}
          isEndless={finishResult.isEndless}
          endlessCheckpoints={finishResult.endlessCheckpoints}
          isNewBestEndless={finishResult.isNewBestEndless}
          unlockedNextTrackId={finishResult.unlockedNextTrackId}
          activeChallenge={activeChallenge}
          comboScore={finishResult.comboScore}
          comboCoins={finishResult.comboCoins}
          aiPlacementRank={finishResult.aiPlacementRank}
          aiCoins={finishResult.aiCoins}
          trackStars={finishResult.trackStars}
          newlyEarnedStars={finishResult.newlyEarnedStars}
          starCoins={finishResult.starCoins}
          totalStars={totalStars}
          hasDoubledCoins={finishResult.hasDoubledCoins}
          hasAffordableUpgradeOrCar={hasAffordableUpgradeOrCar}
          singlePlayerMode={singlePlayerMode}
          hasShareableGhost={finishResult.hasShareableGhost}
          sharedChallengeUrl={sharedChallengeUrl}
          hideExternalChallengeShare={cgStatus.isCrazyGamesEnv}
          canShowRewardedAd={cgStatus.isCrazyGamesEnv && !cgStatus.hasAdblock}
          isAdLoading={isRewardedAdBusy}
          onDoubleCoinsRewarded={(baseCoins) => {
            void handleDoubleCoinsRewarded(baseCoins)
          }}
          onClaimDailyStreak={handleClaimDailyStreak}
          onClaimMission={handleClaimMission}
          onClaimChest={handleClaimDailyChest}
          onSelectSinglePlayerMode={handleSelectSinglePlayerMode}
          onShareChallenge={handleShareFinishChallenge}
          onNextTrack={(id) => {
            void handleNextTrack(id)
          }}
          onRestart={() => {
            void handleRestart()
          }}
          onOpenGarage={handleOpenGarage}
          onMenu={handleBackToMenu}
        />
      )}

      {telemetry.phase === 'FINISHED' &&
        isMultiplayerActive &&
        telemetry.multiplayer && (
          <MultiplayerPodium
            telemetry={telemetry}
            mp={telemetry.multiplayer}
            rewardCoins={mpRewardCoins}
            onRematch={handleStartMultiplayerRace}
            onBackToLobby={handleBackToLobby}
            onLeaveRoom={handleLeaveMultiplayerRoom}
          />
        )}

      {incomingChallenge && (
        <ChallengeModal
          challenge={incomingChallenge}
          onAccept={handleAcceptChallenge}
          onDismiss={handleDismissChallenge}
        />
      )}
    </div>
  )
}

export default App
