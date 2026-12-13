import { getCarDefinition } from '../config/cars'
import type { HudTelemetry, MultiplayerTelemetry } from '../types/game'
import { formatRaceTime } from '../utils/format'

interface MultiplayerPodiumProps {
  telemetry: HudTelemetry
  mp: MultiplayerTelemetry
  rewardCoins: number
  onRematch: () => void
  onBackToLobby: () => void
  onLeaveRoom: () => void
}

function formatOrdinalRank(rank: number): string {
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

export function MultiplayerPodium({
  telemetry,
  mp,
  rewardCoins,
  onRematch,
  onBackToLobby,
  onLeaveRoom,
}: MultiplayerPodiumProps) {
  const leaderFinish =
    mp.standings.find((s) => s.finished && s.finishTime !== null)?.finishTime ?? null

  return (
    <div className="overlay-backdrop" onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="overlay-card podium-card"
        role="dialog"
        aria-modal="true"
        aria-label="Live Race Podium"
      >
        <span className="overlay-eyebrow">
          ROOM {mp.roomCode} · {telemetry.trackName}
        </span>
        <h1 className="overlay-title podium-title">
          FINISHED {formatOrdinalRank(mp.localRank)}!
        </h1>

        <div className="podium-reward-pill">
          <span>RACE REWARD</span>
          <strong>+{rewardCoins} COINS</strong>
        </div>

        <div className="podium-standings-list">
          {mp.standings.map((s) => {
            const car = getCarDefinition(s.carId)
            const isYou = s.id === mp.localPlayerId
            const gap =
              s.finished &&
              s.finishTime !== null &&
              leaderFinish !== null &&
              s.rank > 1
                ? s.finishTime - leaderFinish
                : null

            return (
              <div
                key={s.id}
                className={`podium-row ${isYou ? 'podium-row--you' : ''}`}
              >
                <div className="podium-row-left">
                  <span className={`podium-rank podium-rank--${s.rank}`}>
                    {formatOrdinalRank(s.rank)}
                  </span>
                  <span
                    className="lobby-slot-dot"
                    style={{ backgroundColor: s.colorHex }}
                    aria-hidden="true"
                  />
                  <div className="podium-player-meta">
                    <span className="podium-player-name">
                      {s.name}
                      {isYou && <span className="lobby-role-tag lobby-role-tag--you">YOU</span>}
                    </span>
                    <span className="podium-player-car">{car.name}</span>
                  </div>
                </div>

                <div className="podium-row-right">
                  {s.finished && s.finishTime !== null ? (
                    <>
                      <span className="podium-time">
                        {formatRaceTime(s.finishTime)}
                      </span>
                      {gap !== null && (
                        <span className="podium-gap">+{gap.toFixed(2)}s</span>
                      )}
                    </>
                  ) : (
                    <span className="podium-live-progress">
                      RACING · {Math.round(s.progress * 100)}%
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="podium-actions">
          {mp.isHost ? (
            <>
              <button type="button" className="primary-cta" onClick={onRematch}>
                REMATCH
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={onBackToLobby}
              >
                BACK TO LOBBY
              </button>
            </>
          ) : (
            <div className="lobby-waiting-banner">
              Waiting for host...
            </div>
          )}

          <button type="button" className="secondary-btn" onClick={onLeaveRoom}>
            LEAVE ROOM
          </button>
        </div>
      </div>
    </div>
  )
}
