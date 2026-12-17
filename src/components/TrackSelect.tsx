import { getSurfaceProfile } from '../config/surfaces'
import { TRACKS } from '../config/tracks'
import type { MedalTier, SaveData, SinglePlayerMode } from '../types/game'
import { formatRaceTime } from '../utils/format'
import {
  getTotalStarCount,
  getTrackStars,
  loadGhostRecording,
  MAX_TOTAL_STARS,
} from '../utils/storage'

interface TrackSelectProps {
  activeTrackId: string
  singlePlayerMode: SinglePlayerMode
  saveData: SaveData
  sharedChallengeUrl: string | null
  hideExternalChallengeShare?: boolean
  onSelectSinglePlayerMode: (mode: SinglePlayerMode) => void
  onSelectAndPlay: (trackId: string) => void
  onShareTrackChallenge: (trackId: string) => void
  onUnlockTrack: (trackId: string, cost: number) => void
  onBack: () => void
}

function getMedalLabel(medal: MedalTier | undefined): string | null {
  if (!medal || medal === 'NONE') return null
  return medal
}

export function TrackSelect({
  activeTrackId,
  singlePlayerMode,
  saveData,
  sharedChallengeUrl,
  hideExternalChallengeShare = false,
  onSelectSinglePlayerMode,
  onSelectAndPlay,
  onShareTrackChallenge,
  onUnlockTrack,
  onBack,
}: TrackSelectProps) {
  const totalStars = getTotalStarCount(saveData.trackStars)

  return (
    <div className="modal-backdrop">
      <div className="panel-shell" role="dialog" aria-modal="true" aria-label="Select track">
        <div className="panel-header">
          <div>
            <span className="overlay-eyebrow">5 HANDCRAFTED CIRCUITS</span>
            <h2 className="panel-title">SELECT TRACK</h2>
          </div>
          <div className="panel-header-right">
            <span className="stars-summary-badge" aria-label={`Mastery stars ${totalStars} of ${MAX_TOTAL_STARS}`}>
              ★ {totalStars} / {MAX_TOTAL_STARS}
            </span>
            <div className="coin-wallet-pill">
              <span className="coin-icon" aria-hidden="true" />
              <span>{saveData.totalCoins}</span>
            </div>
            <button type="button" className="panel-back-btn" onClick={onBack}>
              BACK
            </button>
          </div>
        </div>

        <div className="sp-mode-bar" role="group" aria-label="Single player game mode">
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

        {singlePlayerMode === 'ENDLESS' && (
          <div className="endless-banner-hint">
            <span>25s CHECKPOINT TIMER · +11s PER GATE · +2s FOR x3+ DRIFT</span>
            {saveData.endlessBestCheckpoints > 0 && (
              <strong>
                BEST: {saveData.endlessBestCheckpoints} CP ·{' '}
                {saveData.endlessBestScore.toLocaleString()} PTS
              </strong>
            )}
          </div>
        )}

        {sharedChallengeUrl && !hideExternalChallengeShare && (
          <input
            type="text"
            readOnly
            aria-label="Challenge link"
            className="challenge-url-box challenge-url-box--panel"
            value={sharedChallengeUrl}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}

        <div className="track-grid">
          {TRACKS.map((track) => {
            const isUnlocked = saveData.unlockedTrackIds.includes(track.id)
            const isActive = track.id === activeTrackId
            const bestTime = saveData.bestTimes[track.id]
            const bestMedal = getMedalLabel(saveData.bestMedals[track.id])
            const surf = getSurfaceProfile(track.primarySurface)
            const canAfford = saveData.totalCoins >= track.unlockCost
            const hasSavedGhost = Boolean(loadGhostRecording(track.id))
            const stars = getTrackStars(saveData, track.id)

            return (
              <div
                key={track.id}
                className={`track-tile ${isActive ? 'track-tile--active' : ''} ${!isUnlocked ? 'track-tile--locked' : ''}`}
              >
                <div className="track-tile-top">
                  <span className="track-number">TRACK {track.number}</span>
                  <span
                    className="terrain-pill"
                    style={{
                      backgroundColor: track.isMixedSurface ? '#FEF3C7' : surf.badgeBg,
                      color: track.isMixedSurface ? '#92400E' : surf.badgeText,
                    }}
                  >
                    {track.isMixedSurface ? 'MIXED' : surf.name}
                  </span>
                </div>

                <h3 className="track-tile-name">{track.name}</h3>

                <div className="track-stars-row" aria-label="Track mastery stars">
                  <span
                    className={`track-star-chip ${stars.winner ? 'track-star-chip--lit' : ''}`}
                    title="Win 1st Place in Race mode"
                  >
                    {stars.winner ? '★' : '☆'} WIN
                  </span>
                  <span
                    className={`track-star-chip ${stars.driftMaster ? 'track-star-chip--lit' : ''}`}
                    title={`Bank ${track.driftMasterScore.toLocaleString()} drift score`}
                  >
                    {stars.driftMaster ? '★' : '☆'} {track.driftMasterScore.toLocaleString()}
                  </span>
                  <span
                    className={`track-star-chip ${stars.goldTime ? 'track-star-chip--lit' : ''}`}
                    title={`Beat ${track.medalTimes.gold}s Gold Time`}
                  >
                    {stars.goldTime ? '★' : '☆'} &lt;{track.medalTimes.gold}s
                  </span>
                </div>

                <div className="track-tile-meta">
                  <span>
                    BEST:{' '}
                    <strong>
                      {bestTime !== undefined ? formatRaceTime(bestTime) : '--:--.--'}
                    </strong>
                  </span>
                  {bestMedal ? (
                    <span className={`mini-medal mini-medal--${bestMedal.toLowerCase()}`}>
                      {bestMedal}
                    </span>
                  ) : (
                    <span className="track-gold-target">
                      GOLD &lt; {track.medalTimes.gold}s
                    </span>
                  )}
                </div>

                {isUnlocked ? (
                  <div className="track-tile-actions">
                    <button
                      type="button"
                      className="track-tile-cta"
                      onClick={() => onSelectAndPlay(track.id)}
                    >
                      {isActive
                        ? singlePlayerMode === 'ENDLESS'
                          ? 'ENDLESS DRIFT'
                          : 'PLAY TRACK'
                        : singlePlayerMode === 'RACE'
                          ? 'RACE'
                          : singlePlayerMode === 'ENDLESS'
                            ? 'ENDLESS'
                            : 'TIME TRIAL'}
                    </button>
                    {hasSavedGhost && !hideExternalChallengeShare && (
                      <button
                        type="button"
                        className="track-share-btn"
                        title="Share PB Ghost Challenge Link"
                        onClick={() => onShareTrackChallenge(track.id)}
                      >
                        CHALLENGE
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="track-lock-actions">
                    <span className="track-lock-hint">
                      Top 2 on Track {track.number - 1} or unlock early
                    </span>
                    <button
                      type="button"
                      className="unlock-coin-btn"
                      disabled={!canAfford}
                      onClick={() => onUnlockTrack(track.id, track.unlockCost)}
                    >
                      UNLOCK ({track.unlockCost} COINS)
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
