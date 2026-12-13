import { getSurfaceProfile } from '../config/surfaces'
import { TRACKS } from '../config/tracks'
import type { MedalTier, SaveData } from '../types/game'
import { formatRaceTime } from '../utils/format'
import { loadGhostRecording } from '../utils/storage'

interface TrackSelectProps {
  activeTrackId: string
  saveData: SaveData
  sharedChallengeUrl: string | null
  hideExternalChallengeShare?: boolean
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
  saveData,
  sharedChallengeUrl,
  hideExternalChallengeShare = false,
  onSelectAndPlay,
  onShareTrackChallenge,
  onUnlockTrack,
  onBack,
}: TrackSelectProps) {
  return (
    <div className="modal-backdrop">
      <div className="panel-shell" role="dialog" aria-modal="true" aria-label="Select track">
        <div className="panel-header">
          <div>
            <span className="overlay-eyebrow">5 HANDCRAFTED CIRCUITS</span>
            <h2 className="panel-title">SELECT TRACK</h2>
          </div>
          <div className="panel-header-right">
            <div className="coin-wallet-pill">
              <span className="coin-icon" aria-hidden="true" />
              <span>{saveData.totalCoins}</span>
            </div>
            <button type="button" className="panel-back-btn" onClick={onBack}>
              BACK
            </button>
          </div>
        </div>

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
                      {isActive ? 'PLAY TRACK' : 'RACE'}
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
                      Finish Track {track.number - 1} or unlock early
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
