import { getCarDefinition } from '../config/cars'
import { getSurfaceProfile } from '../config/surfaces'
import { getTrackById } from '../config/tracks'
import type { CarId, HandlingMode, SaveData, SinglePlayerMode } from '../types/game'
import {
  getCompletedMissionCount,
  getDailyRewardForDay,
  getNextDailyRewardTeaser,
} from '../utils/dailySystem'

interface MainMenuProps {
  activeTrackId: string
  selectedCarId: CarId
  handlingMode: HandlingMode
  singlePlayerMode: SinglePlayerMode
  saveData: SaveData
  racerName: string
  totalCoins: number
  totalStars: number
  hasAffordableUpgradeOrCar: boolean
  isMuted: boolean
  onPlay: () => void
  onSelectSinglePlayerMode: (mode: SinglePlayerMode) => void
  onOpenTracks: () => void
  onOpenGarage: () => void
  onOpenMultiplayer: () => void
  onOpenDaily: () => void
  onClaimDailyStreak: () => void
  onSelectMode: (mode: HandlingMode) => void
  onChangeRacerName: (name: string) => void
  onToggleMute: () => void
}

export function MainMenu({
  activeTrackId,
  selectedCarId,
  handlingMode,
  singlePlayerMode,
  saveData,
  racerName,
  totalCoins,
  totalStars,
  hasAffordableUpgradeOrCar,
  isMuted,
  onPlay,
  onSelectSinglePlayerMode,
  onOpenTracks,
  onOpenGarage,
  onOpenMultiplayer,
  onOpenDaily,
  onClaimDailyStreak,
  onSelectMode,
  onChangeRacerName,
  onToggleMute,
}: MainMenuProps) {
  const track = getTrackById(activeTrackId)
  const car = getCarDefinition(selectedCarId)
  const surface = getSurfaceProfile(track.primarySurface)
  const todayReward = getDailyRewardForDay(saveData.dailyStreak)
  const nextReward = getNextDailyRewardTeaser(saveData.dailyStreak)
  const completedMissions = getCompletedMissionCount(saveData.dailyMissions)
  const showReturnStreakStrip =
    !saveData.claimedToday &&
    (saveData.totalRacesCompleted >= 1 || saveData.dailyStreak >= 2)

  return (
    <div className="menu-shell">
      {/* Top-right: Daily Pills + Racer Name + Coin Wallet + Audio Mute */}
      <div className="menu-top-bar">
        <button
          type="button"
          className={`daily-top-pill ${!saveData.claimedToday ? 'daily-top-pill--pulse' : ''}`}
          onClick={onOpenDaily}
          title="View 7-Day Streak & Daily Missions"
        >
          <span>
            {!saveData.claimedToday
              ? `DAY ${saveData.dailyStreak} GIFT · ${todayReward.shortLabel}`
              : `DAY ${saveData.dailyStreak} ✓`}
          </span>
        </button>

        <button
          type="button"
          className="daily-missions-top-pill"
          onClick={onOpenDaily}
          title="Open Daily Missions"
        >
          DAILY {completedMissions}/3
        </button>

        <label className="racer-name-pill" title="Edit racer name (max 12 chars)">
          <span className="racer-name-tag">TAG</span>
          <input
            type="text"
            className="racer-name-input"
            value={racerName}
            maxLength={12}
            aria-label="Racer name"
            onChange={(e) => onChangeRacerName(e.target.value)}
            onBlur={(e) => onChangeRacerName(e.target.value || 'DRIVER')}
          />
        </label>

        <div className="coin-wallet-pill" aria-label="Total coins">
          <span className="coin-icon" aria-hidden="true" />
          <span>{totalCoins}</span>
        </div>

        <button
          type="button"
          className={`hud-action-btn hud-action-btn--icon ${isMuted ? 'hud-action-btn--muted' : ''}`}
          onClick={onToggleMute}
          title={isMuted ? 'Unmute audio (M)' : 'Mute audio (M)'}
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={isMuted}
        >
          {isMuted ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="22" y1="9" x2="16" y2="15" />
              <line x1="16" y1="9" x2="22" y2="15" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>
      </div>

      {/* Left-aligned clean daylight menu card keeping 1-click Play open */}
      <div className="title-card">
        <div className="title-card-top-row">
          <span className="overlay-eyebrow">
            TRACK {track.number} · {track.isMixedSurface ? 'MIXED TERRAIN' : surface.name}
          </span>
          <span className="stars-summary-badge" aria-label={`Mastery stars ${totalStars} of 15`}>
            ★ {totalStars} / 15
          </span>
        </div>
        <h1 className="title-logo">APEX DRIFT</h1>
        <p className="title-active-meta">
          <strong>{track.name}</strong> · {car.name}
        </p>

        {showReturnStreakStrip && (
          <div className="inline-streak-strip">
            <div className="inline-streak-copy">
              <span className="inline-streak-title">
                DAY {saveData.dailyStreak} GIFT: {todayReward.fullLabel}
              </span>
              <span className="inline-streak-sub">
                TOMORROW: {nextReward.fullLabel}
              </span>
            </div>
            <button
              type="button"
              className="inline-streak-claim-btn"
              onClick={onClaimDailyStreak}
            >
              CLAIM
            </button>
          </div>
        )}

        <div className="sp-mode-bar sp-mode-bar--menu" role="group" aria-label="Single player game mode">
          <button
            type="button"
            className={`sp-mode-pill ${singlePlayerMode === 'RACE' ? 'sp-mode-pill--active' : ''}`}
            onClick={() => onSelectSinglePlayerMode('RACE')}
          >
            RACE (3 AI)
          </button>
          <button
            type="button"
            className={`sp-mode-pill ${singlePlayerMode === 'ENDLESS' ? 'sp-mode-pill--active' : ''}`}
            onClick={() => onSelectSinglePlayerMode('ENDLESS')}
          >
            ENDLESS
          </button>
          <button
            type="button"
            className={`sp-mode-pill ${singlePlayerMode === 'TIME_TRIAL' ? 'sp-mode-pill--active' : ''}`}
            onClick={() => onSelectSinglePlayerMode('TIME_TRIAL')}
          >
            TIME TRIAL
          </button>
        </div>

        <div className="title-actions">
          <button type="button" className="primary-cta" onClick={onPlay}>
            {singlePlayerMode === 'ENDLESS'
              ? 'PLAY ENDLESS'
              : singlePlayerMode === 'TIME_TRIAL'
                ? 'TIME TRIAL'
                : 'PLAY'}
          </button>

          <div className="title-secondary-row">
            <button type="button" className="secondary-btn" onClick={onOpenTracks}>
              TRACKS
            </button>
            <button
              type="button"
              className="secondary-btn secondary-btn--with-badge"
              onClick={onOpenGarage}
            >
              <span>GARAGE</span>
              {hasAffordableUpgradeOrCar && (
                <span className="upgrade-notify-pill">UPGRADE!</span>
              )}
            </button>
          </div>

          <button
            type="button"
            className="friends-cta-btn"
            onClick={onOpenMultiplayer}
          >
            <span>RACE FRIENDS</span>
            <span className="friends-cta-tag">2–4 PLAYERS LIVE</span>
          </button>
        </div>

        <div className="mode-switch mode-switch--compact" role="group" aria-label="Handling mode">
          <button
            type="button"
            className={`mode-btn ${handlingMode === 'ARCADE' ? 'mode-btn--active' : ''}`}
            onClick={() => onSelectMode('ARCADE')}
          >
            ARCADE (Auto-Gas)
          </button>
          <button
            type="button"
            className={`mode-btn ${handlingMode === 'PRO' ? 'mode-btn--active' : ''}`}
            onClick={() => onSelectMode('PRO')}
          >
            PRO (Manual)
          </button>
        </div>
      </div>
    </div>
  )
}

