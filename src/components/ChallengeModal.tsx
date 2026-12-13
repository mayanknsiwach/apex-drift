import { getCarDefinition } from '../config/cars'
import { getSurfaceProfile } from '../config/surfaces'
import { getTrackById } from '../config/tracks'
import type { GhostRecording } from '../types/game'
import { formatRaceTime } from '../utils/format'

interface ChallengeModalProps {
  challenge: GhostRecording
  onAccept: () => void
  onDismiss: () => void
}

export function ChallengeModal({
  challenge,
  onAccept,
  onDismiss,
}: ChallengeModalProps) {
  const track = getTrackById(challenge.trackId)
  const car = getCarDefinition(challenge.carId)
  const surface = getSurfaceProfile(track.primarySurface)

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="overlay-card challenge-card" role="dialog" aria-modal="true" aria-label="Friend Challenge Received">
        <span className="challenge-badge">GHOST CHALLENGE RECEIVED</span>
        <h2 className="challenge-title">
          {challenge.racerName} CHALLENGED YOU!
        </h2>
        <p className="challenge-sub">
          Beat their amber-gold ghost across <strong>{track.name}</strong>
        </p>

        <div className="challenge-summary-box">
          <div className="challenge-row">
            <span>TRACK</span>
            <strong>
              {track.name} ({track.isMixedSurface ? 'MIXED' : surface.name})
            </strong>
          </div>
          <div className="challenge-row">
            <span>VEHICLE</span>
            <strong>{car.name}</strong>
          </div>
          <div className="challenge-row challenge-row--target">
            <span>TARGET TIME</span>
            <strong>{formatRaceTime(challenge.totalTime)}</strong>
          </div>
        </div>

        <div className="challenge-actions">
          <button type="button" className="primary-cta" onClick={onAccept}>
            ACCEPT &amp; RACE GHOST
          </button>
          <button type="button" className="secondary-btn" onClick={onDismiss}>
            DISMISS
          </button>
        </div>
      </div>
    </div>
  )
}
