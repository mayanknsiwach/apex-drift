import { useState } from 'react'
import { getCarDefinition } from '../config/cars'
import { getSurfaceProfile } from '../config/surfaces'
import { getTrackById, TRACKS } from '../config/tracks'
import type { MultiplayerTelemetry } from '../types/game'

interface MultiplayerLobbyProps {
  mp: MultiplayerTelemetry
  racerName: string
  isCreating: boolean
  isJoining: boolean
  sharedInviteUrl: string | null
  onChangeRacerName: (name: string) => void
  onCreateRoom: () => void
  onJoinRoom: (code: string) => void
  onCopyInvite: (code: string) => void
  onSelectTrack: (trackId: string) => void
  onStartRace: () => void
  onLeaveRoom: () => void
  onBackToMenu: () => void
}

export function MultiplayerLobby({
  mp,
  racerName,
  isCreating,
  isJoining,
  sharedInviteUrl,
  onChangeRacerName,
  onCreateRoom,
  onJoinRoom,
  onCopyInvite,
  onSelectTrack,
  onStartRace,
  onLeaveRoom,
  onBackToMenu,
}: MultiplayerLobbyProps) {
  const [roomCodeInput, setRoomCodeInput] = useState('')

  const activeTrack = getTrackById(mp.trackId)
  const surface = getSurfaceProfile(activeTrack.primarySurface)
  const orderedPlayers = [...mp.standings].sort((a, b) => a.slot - b.slot)

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (roomCodeInput.trim().length === 4) {
      onJoinRoom(roomCodeInput.trim().toUpperCase())
    }
  }

  return (
    <div
      className="menu-shell lobby-shell"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="lobby-card" role="dialog" aria-modal="true" aria-label="Multiplayer Friend Room">
        <div className="lobby-header-row">
          <div className="lobby-eyebrow-stack">
            <span className="overlay-eyebrow">LIVE FRIEND ROOMS · NO COLLISIONS</span>
            <span className="fair-play-pill">FAIR PLAY · STOCK SPECS</span>
          </div>
          <label className="racer-name-pill lobby-tag-pill" title="Your racer tag">
            <span className="racer-name-tag">TAG</span>
            <input
              type="text"
              className="racer-name-input"
              value={racerName}
              maxLength={12}
              aria-label="Racer tag"
              onChange={(e) => onChangeRacerName(e.target.value)}
              onBlur={(e) => onChangeRacerName(e.target.value || 'DRIVER')}
            />
          </label>
        </div>

        {!mp.isConfigured && (
          <div className="lobby-notice-banner">
            Firebase Realtime Database is not configured yet. Single-player & Ghost links still work offline!
          </div>
        )}

        {mp.error && <div className="lobby-error-banner">{mp.error}</div>}

        {!mp.roomCode ? (
          <>
            <h1 className="lobby-title">RACE FRIENDS</h1>
            <p className="lobby-subtitle">
              Create a 4-player room or enter a friend&apos;s room code to drift head-to-head live.
            </p>

            <div className="lobby-entry-actions">
              <button
                type="button"
                className="primary-cta"
                onClick={onCreateRoom}
                disabled={isCreating || isJoining || !mp.isConfigured}
              >
                {isCreating ? 'CREATING ROOM...' : 'CREATE ROOM'}
              </button>

              <div className="lobby-divider">
                <span>OR JOIN EXISTING ROOM</span>
              </div>

              <form className="lobby-join-row" onSubmit={handleJoinSubmit}>
                <input
                  type="text"
                  className="lobby-code-input"
                  placeholder="CODE"
                  value={roomCodeInput}
                  maxLength={4}
                  autoComplete="off"
                  autoCapitalize="characters"
                  aria-label="4-character room code"
                  onChange={(e) => {
                    const clean = e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 4)
                    setRoomCodeInput(clean)
                  }}
                />
                <button
                  type="submit"
                  className="friends-cta-btn lobby-join-btn"
                  disabled={
                    roomCodeInput.length !== 4 ||
                    isJoining ||
                    isCreating ||
                    !mp.isConfigured
                  }
                >
                  {isJoining ? 'JOINING...' : 'JOIN ROOM'}
                </button>
              </form>

              <button
                type="button"
                className="secondary-btn"
                onClick={onBackToMenu}
              >
                BACK TO MENU
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="lobby-room-top">
              <div className="lobby-room-badge">
                <span className="lobby-room-badge-label">ROOM</span>
                <span className="lobby-room-code">{mp.roomCode}</span>
              </div>
              <button
                type="button"
                className="challenge-share-cta lobby-invite-btn"
                onClick={() => onCopyInvite(mp.roomCode!)}
              >
                COPY INVITE LINK
              </button>
            </div>

            {sharedInviteUrl && (
              <input
                type="text"
                readOnly
                className="challenge-url-box lobby-url-input"
                value={sharedInviteUrl}
                aria-label="Shareable room invite link"
                onFocus={(e) => e.currentTarget.select()}
              />
            )}

            <div className="lobby-section">
              <div className="lobby-section-head">
                <span>TRACK</span>
                <span
                  className="hud-mode-badge"
                  style={{ background: surface.badgeBg, color: surface.badgeText }}
                >
                  {activeTrack.isMixedSurface ? 'MIXED' : surface.name}
                </span>
              </div>

              {mp.isHost ? (
                <div className="lobby-track-pills" role="group" aria-label="Select track">
                  {TRACKS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`lobby-track-pill ${mp.trackId === t.id ? 'lobby-track-pill--active' : ''}`}
                      onClick={() => onSelectTrack(t.id)}
                    >
                      <span className="lobby-track-num">T{t.number}</span>
                      <span className="lobby-track-name">{t.name}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="lobby-guest-track-pill">
                  <span>
                    T{activeTrack.number} · {activeTrack.name}
                  </span>
                  <span className="lobby-guest-note">Selected by host</span>
                </div>
              )}
            </div>

            <div className="lobby-section">
              <div className="lobby-section-head">
                <span>PLAYERS ({orderedPlayers.length}/4)</span>
                <span className="lobby-slot-hint">NO COLLISIONS</span>
              </div>

              <div className="lobby-player-list">
                {orderedPlayers.map((p) => {
                  const car = getCarDefinition(p.carId)
                  const isPlayerHost = p.id === mp.hostId
                  const isYou = p.id === mp.localPlayerId
                  return (
                    <div key={p.id} className="lobby-player-row">
                      <div className="lobby-player-left">
                        <span
                          className="lobby-slot-dot"
                          style={{ backgroundColor: p.colorHex }}
                          aria-hidden="true"
                        />
                        <span className="lobby-player-name">{p.name}</span>
                        {isPlayerHost && (
                          <span className="lobby-role-tag lobby-role-tag--host">HOST</span>
                        )}
                        {isYou && (
                          <span className="lobby-role-tag lobby-role-tag--you">YOU</span>
                        )}
                      </div>
                      <span className="lobby-player-car">{car.name}</span>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="lobby-footer-actions">
              {mp.isHost ? (
                <>
                  <button
                    type="button"
                    className="primary-cta"
                    onClick={onStartRace}
                  >
                    START RACE
                  </button>
                  <p className="lobby-host-subnote">
                    Invite up to 3 friends or start now
                  </p>
                </>
              ) : (
                <div className="lobby-waiting-banner">
                  Waiting for host to start...
                </div>
              )}

              <button
                type="button"
                className="secondary-btn"
                onClick={onLeaveRoom}
              >
                LEAVE ROOM
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
