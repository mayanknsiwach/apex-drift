import { useState } from 'react'
import { getSurfaceProfile } from '../config/surfaces'
import type { HudFeedbackEvent, HudTelemetry } from '../types/game'
import { formatRaceTime } from '../utils/format'

interface HUDProps {
  telemetry: HudTelemetry
  feedbacks: HudFeedbackEvent[]
  hasTouchControls: boolean
  showTouchArrows: boolean
  onRestart: () => void
  onPause: () => void
  onToggleMute: () => void
  onToggleTouchArrows: () => void
}

function formatSplitDelta(delta: number): string {
  const sign = delta > 0 ? '+' : ''
  return `${sign}${delta.toFixed(2)}s`
}

function formatRankOrdinal(rank: number): string {
  switch (rank) {
    case 1:
      return '1ST'
    case 2:
      return '2ND'
    case 3:
      return '3RD'
    default:
      return `${rank}TH`
  }
}

export function HUD({
  telemetry,
  feedbacks,
  hasTouchControls,
  showTouchArrows,
  onRestart,
  onPause,
  onToggleMute,
  onToggleTouchArrows,
}: HUDProps) {
  const [standingsExpanded, setStandingsExpanded] = useState(false)
  const progressPct = Math.min(100, Math.max(0, Math.round(telemetry.progress * 100)))
  const boostPct = Math.min(100, Math.max(0, Math.round(telemetry.boostCharge)))
  const boostReady = telemetry.boostCharge >= 20 || telemetry.isBoosting
  const surface = getSurfaceProfile(telemetry.activeSurface)
  const mp = telemetry.multiplayer?.roomCode ? telemetry.multiplayer : null
  const endless = telemetry.endless?.active ? telemetry.endless : null
  const endlessLowTime = Boolean(endless && endless.timeRemaining < 6.0)
  const activeStandings = mp
    ? mp.standings
    : telemetry.isAiRaceActive && telemetry.raceStandings.length > 0
      ? telemetry.raceStandings
      : null
  const activeRank = mp ? mp.localRank : telemetry.localRaceRank
  const activeCountdown = mp?.countdownText ?? telemetry.countdownText
  const combo = telemetry.combo

  const telemetryClass = hasTouchControls
    ? showTouchArrows && telemetry.handlingMode === 'PRO'
      ? 'hud-telemetry hud-telemetry--above-touch-pro'
      : 'hud-telemetry hud-telemetry--above-touch'
    : 'hud-telemetry'

  const stopBtnPropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation()
  }

  return (
    <>
      <div
        className={`splash-flash ${telemetry.isRespawning ? 'splash-flash--active' : ''}`}
      />
      <div
        className={`speed-lines-flash ${telemetry.speedLinesActive ? 'speed-lines-flash--active' : ''}`}
      />
      <div className="hud-layer">
        <div className="hud-top-bar">
          {/* Top-Left: Track + Surface + Progress + Coins + Cones + Live Multiplayer Position */}
          <div className="hud-top-left-stack">
            <div className="hud-pill hud-track-card">
              <div className="hud-track-header">
                <span className="hud-track-name">{telemetry.trackName}</span>
                <span
                  className="hud-mode-badge"
                  style={{ background: surface.badgeBg, color: surface.badgeText }}
                >
                  {surface.name}
                </span>
              </div>
              <div className="hud-progress-row">
                <div className="hud-progress-track">
                  <div
                    className="hud-progress-fill"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <span className="hud-progress-pct">{progressPct}%</span>
              </div>
              <div className="hud-stats-mini-row">
                {endless ? (
                  <span className="hud-endless-mini">
                    CP {endless.checkpointsCleared} · L{endless.loopNumber}
                  </span>
                ) : (
                  <span className="hud-coins-mini">
                    <span className="coin-dot" aria-hidden="true" />
                    {telemetry.coinsCollected}/{telemetry.totalCoinsInTrack}
                  </span>
                )}
                <span className="hud-cones-mini">
                  <span className="hud-cones-dot" aria-hidden="true" />
                  {telemetry.conesHit}/{telemetry.totalCones}
                </span>
              </div>
            </div>

            {activeStandings && (
              <div
                className={`hud-pill hud-mp-standings ${standingsExpanded ? 'hud-mp-standings--open' : ''}`}
                onPointerDown={stopBtnPropagation}
              >
                <button
                  type="button"
                  className="hud-mp-rank-pill"
                  onClick={(e) => {
                    e.stopPropagation()
                    setStandingsExpanded((prev) => !prev)
                  }}
                  aria-label="Live race position and standings"
                  aria-expanded={standingsExpanded}
                >
                  <span className="hud-mp-rank-value">
                    {formatRankOrdinal(activeRank)} / {activeStandings.length}
                  </span>
                  <span className="hud-mp-expand-caret" aria-hidden="true">
                    {standingsExpanded ? '▴' : '▾'}
                  </span>
                </button>

                <div className="hud-mp-mini-list">
                  {activeStandings.map((s) => {
                    const isLocal = mp
                      ? s.id === mp.localPlayerId
                      : 'isPlayer' in s && s.isPlayer
                    return (
                      <div
                        key={s.id}
                        className={`hud-mp-mini-row ${isLocal ? 'hud-mp-mini-row--you' : ''}`}
                      >
                        <span className="hud-mp-mini-rank">{s.rank}.</span>
                        <span
                          className="hud-mp-mini-dot"
                          style={{ backgroundColor: s.colorHex }}
                        />
                        <span className="hud-mp-mini-name">{s.name}</span>
                        <span className="hud-mp-mini-prog">
                          {s.finished ? 'FIN' : `${Math.round(s.progress * 100)}%`}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Top-Center: Endless Checkpoint Countdown OR Stopwatch + Split Delta */}
          <div className="hud-center-stack">
            <div
              className={`hud-pill hud-timer-pill ${endless ? 'hud-timer-pill--endless' : ''} ${endlessLowTime ? 'hud-timer-pill--urgent' : ''}`}
              aria-label={endless ? 'Endless checkpoint timer' : 'Race stopwatch'}
            >
              <svg
                className="hud-timer-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="13" r="8" />
                <path d="M12 9v4l2.5 1.5" />
                <path d="M9 3h6" />
              </svg>
              <span>
                {endless
                  ? `${endless.timeRemaining.toFixed(1)}s`
                  : formatRaceTime(telemetry.elapsedTime)}
              </span>
            </div>

            {endless && (
              <div className="hud-endless-cp-pill" aria-label="Endless checkpoints">
                CHECKPOINTS: {endless.checkpointsCleared}
              </div>
            )}

            {telemetry.splitDelta !== null && (
              <div
                className={`hud-delta-pill ${telemetry.splitDelta <= 0 ? 'hud-delta-pill--ahead' : 'hud-delta-pill--behind'}`}
                aria-label="Ghost split delta"
              >
                {formatSplitDelta(telemetry.splitDelta)}
              </div>
            )}

            {combo.unbankedPoints > 0 ? (
              <div className="hud-combo-pill" aria-label="Active drift combo">
                <div className="hud-combo-top">
                  <span className="hud-combo-pts">
                    +{combo.unbankedPoints.toLocaleString()}
                  </span>
                  <span className="hud-combo-mult">
                    x{combo.multiplier}
                    {combo.multiplier >= 5 ? ' MAX' : ''}
                  </span>
                </div>
                <div className="hud-combo-bar-bg">
                  <div
                    className="hud-combo-bar-fill"
                    style={{ width: `${Math.round(combo.graceRatio * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              combo.totalBankedScore > 0 && (
                <div className="hud-combo-banked-mini" aria-label="Banked drift score">
                  DRIFT: {combo.totalBankedScore.toLocaleString()}
                </div>
              )
            )}
          </div>

          {/* Top-Right: Pause (||) + Mute (M) + Restart (R) + Touch UI */}
          <div className="hud-actions" onPointerDown={stopBtnPropagation}>
            <button
              type="button"
              className="hud-action-btn hud-action-btn--icon"
              onPointerDown={stopBtnPropagation}
              onClick={(e) => {
                e.stopPropagation()
                onPause()
              }}
              title="Pause race (Esc / P)"
              aria-label="Pause race"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
            </button>

            <button
              type="button"
              className={`hud-action-btn hud-action-btn--icon ${telemetry.isMuted ? 'hud-action-btn--muted' : ''}`}
              onPointerDown={stopBtnPropagation}
              onClick={(e) => {
                e.stopPropagation()
                onToggleMute()
              }}
              title={telemetry.isMuted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              aria-label={telemetry.isMuted ? 'Unmute audio' : 'Mute audio'}
              aria-pressed={telemetry.isMuted}
              data-audio-state={telemetry.audioState}
            >
              {telemetry.isMuted ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="22" y1="9" x2="16" y2="15" />
                  <line x1="16" y1="9" x2="22" y2="15" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              )}
            </button>

            <button
              type="button"
              className="hud-action-btn"
              onPointerDown={stopBtnPropagation}
              onClick={(e) => {
                e.stopPropagation()
                onRestart()
              }}
              title="Restart race (R)"
              aria-label="Restart race"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
              <span>R</span>
            </button>

            <button
              type="button"
              className={`hud-action-btn hud-action-btn--touch ${showTouchArrows ? 'hud-action-btn--active' : ''}`}
              onPointerDown={stopBtnPropagation}
              onClick={(e) => {
                e.stopPropagation()
                onToggleTouchArrows()
              }}
              title="Toggle arrow steering buttons"
              aria-pressed={showTouchArrows}
            >
              <span className="touch-label-desktop">TOUCH UI</span>
              <span className="touch-label-mobile">TOUCH</span>
            </button>
          </div>
        </div>

        {/* Synchronized Multiplayer / AI Grid Countdown Overlay */}
        {activeCountdown && (
          <div
            className="hud-countdown-overlay"
            aria-live="assertive"
            aria-label="Race start countdown"
          >
            <div
              className={`hud-countdown-pill ${activeCountdown === 'GO!' ? 'hud-countdown-pill--go' : ''}`}
            >
              {activeCountdown}
            </div>
          </div>
        )}

        {/* Non-blocking Pop & Fade Event Feedback Pills */}
        {feedbacks.length > 0 && (
          <div className="hud-feedback-stack" aria-live="polite">
            {feedbacks.map((item) => (
              <div
                key={item.id}
                className={`hud-feedback-pill hud-feedback-pill--${item.tone}`}
              >
                {item.label}
              </div>
            ))}
          </div>
        )}

        {/* Zero-friction First-Run Control Hint (fades smoothly after 1.5s steering) */}
        <div
          className={`hud-onboarding-wrap ${hasTouchControls ? 'hud-onboarding-wrap--mobile' : ''} ${telemetry.showOnboardingHint ? 'hud-onboarding-wrap--visible' : ''}`}
          aria-hidden={!telemetry.showOnboardingHint}
        >
          <div className="hud-onboarding-pill">
            {hasTouchControls
              ? 'TOUCH & DRAG TO DRIFT · TAP BOOST'
              : 'A / D OR ← / → TO DRIFT · SHIFT / SPACE FOR BOOST'}
          </div>
        </div>

        {/* Bottom-Right: Drift Combo, Boost Bar, Speedometer */}
        <div className={telemetryClass}>
          {telemetry.isDrifting && telemetry.driftCombo > 0 && (
            <div className="hud-drift-badge">DRIFT x{telemetry.driftCombo}</div>
          )}

          <div className="hud-boost-wrap">
            <div className="hud-boost-label-row">
              <span>{telemetry.isBoosting ? 'TURBO!' : 'BOOST'}</span>
              <span>{boostPct}%</span>
            </div>
            <div className="hud-boost-bar-bg">
              <div
                className={`hud-boost-bar-fill ${boostReady ? 'hud-boost-bar-fill--ready' : ''}`}
                style={{ width: `${boostPct}%` }}
              />
            </div>
          </div>

          <div className="hud-speed-card">
            <span className="hud-speed-value">{telemetry.speedKmh}</span>
            <span className="hud-speed-unit">KM/H</span>
          </div>
        </div>
      </div>
    </>
  )
}
