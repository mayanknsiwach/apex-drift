import { TRACKS } from '../config/tracks'
import type { GhostRecording, HudTelemetry, MedalTier } from '../types/game'
import { formatRaceTime } from '../utils/format'
import { getMedalBonus } from '../utils/storage'

interface FinishOverlayProps {
  telemetry: HudTelemetry
  medal: MedalTier
  isNewBest: boolean
  unlockedNextTrackId: string | null
  activeChallenge: GhostRecording | null
  hasShareableGhost: boolean
  sharedChallengeUrl: string | null
  hideExternalChallengeShare?: boolean
  canShowRewardedAd?: boolean
  isAdLoading?: boolean
  onWatchRewardedAd?: () => void
  onShareChallenge: () => void
  onNextTrack: (trackId: string) => void
  onRestart: () => void
  onMenu: () => void
}

function formatMedalLabel(medal: MedalTier): { label: string; tierClass: string } {
  switch (medal) {
    case 'GOLD':
      return { label: 'GOLD MEDAL', tierClass: 'gold' }
    case 'SILVER':
      return { label: 'SILVER MEDAL', tierClass: 'silver' }
    case 'BRONZE':
      return { label: 'BRONZE MEDAL', tierClass: 'bronze' }
    default:
      return { label: 'FINISH COMPLETE', tierClass: 'none' }
  }
}

export function FinishOverlay({
  telemetry,
  medal,
  isNewBest,
  unlockedNextTrackId,
  activeChallenge,
  hasShareableGhost,
  sharedChallengeUrl,
  hideExternalChallengeShare = false,
  canShowRewardedAd = false,
  isAdLoading = false,
  onWatchRewardedAd,
  onShareChallenge,
  onNextTrack,
  onRestart,
  onMenu,
}: FinishOverlayProps) {
  const finalTime = telemetry.finishTime ?? telemetry.elapsedTime
  const badge = formatMedalLabel(medal)
  const medalBonus = getMedalBonus(medal)
  const totalAwarded = telemetry.coinsCollected + medalBonus

  const currentIdx = TRACKS.findIndex((t) => t.id === telemetry.trackId)
  const nextTrack =
    currentIdx >= 0 && currentIdx + 1 < TRACKS.length ? TRACKS[currentIdx + 1] : null

  const challengeDelta =
    activeChallenge && activeChallenge.trackId === telemetry.trackId
      ? finalTime - activeChallenge.totalTime
      : null

  return (
    <div className="overlay-backdrop" onPointerDown={(e) => e.stopPropagation()}>
      <div className="overlay-card" role="dialog" aria-modal="true">
        <span className="overlay-eyebrow">{telemetry.trackName} · FINISH</span>
        <h1 className="overlay-title">RUN COMPLETE</h1>

        {challengeDelta !== null && activeChallenge && (
          <div
            className={`challenge-result-banner ${challengeDelta <= 0 ? 'challenge-result-banner--win' : 'challenge-result-banner--loss'}`}
          >
            {challengeDelta <= 0
              ? `BEAT ${activeChallenge.racerName} BY ${challengeDelta.toFixed(2)}s!`
              : `${activeChallenge.racerName} WON BY +${challengeDelta.toFixed(2)}s`}
          </div>
        )}

        <div className="finish-time-row">
          <div className="finish-time-value">{formatRaceTime(finalTime)}</div>
          {isNewBest && <span className="new-best-badge">NEW BEST!</span>}
        </div>

        <div className={`medal-badge medal-badge--${badge.tierClass}`}>
          {badge.label}
        </div>

        <div className="reward-box">
          <div className="reward-row">
            <span>Track Coins ({telemetry.coinsCollected} / {telemetry.totalCoinsInTrack})</span>
            <strong>+{telemetry.coinsCollected}</strong>
          </div>
          <div className="reward-row">
            <span>{medal === 'NONE' ? 'Finish' : medal} Bonus</span>
            <strong>+{medalBonus}</strong>
          </div>
          <div className="reward-row reward-row--total">
            <span>Total Earned</span>
            <strong>+{totalAwarded} COINS</strong>
          </div>
        </div>

        {unlockedNextTrackId && nextTrack && (
          <div className="unlocked-banner">
            UNLOCKED: {nextTrack.name}!
          </div>
        )}

        <div className="finish-actions">
          {canShowRewardedAd && onWatchRewardedAd && (
            <button
              type="button"
              className="reward-ad-btn"
              disabled={isAdLoading}
              onClick={onWatchRewardedAd}
            >
              {isAdLoading ? 'LOADING AD...' : '+50 COINS (AD)'}
            </button>
          )}

          {hasShareableGhost && !hideExternalChallengeShare && (
            <>
              <button
                type="button"
                className="challenge-share-cta"
                onClick={onShareChallenge}
              >
                CHALLENGE FRIEND
              </button>
              {sharedChallengeUrl && (
                <input
                  type="text"
                  readOnly
                  aria-label="Challenge link"
                  className="challenge-url-box"
                  value={sharedChallengeUrl}
                  onFocus={(e) => e.currentTarget.select()}
                />
              )}
            </>
          )}

          {nextTrack && !activeChallenge && (
            <button
              type="button"
              className="primary-cta"
              onClick={() => onNextTrack(nextTrack.id)}
            >
              NEXT TRACK
            </button>
          )}

          <div className="finish-secondary-row">
            <button
              type="button"
              className={nextTrack && !activeChallenge ? 'secondary-btn' : 'primary-cta'}
              onClick={onRestart}
            >
              {activeChallenge ? 'REMATCH (R)' : 'RACE AGAIN (R)'}
            </button>
            <button type="button" className="secondary-btn" onClick={onMenu}>
              MENU
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
