import type { HandlingMode } from '../types/game'

interface PauseModalProps {
  trackName: string
  ghostEnabled: boolean
  hasActiveGhost: boolean
  handlingMode: HandlingMode
  isMuted: boolean
  isMultiplayer?: boolean
  onResume: () => void
  onRestart: () => void
  onToggleGhost: () => void
  onSelectMode: (mode: HandlingMode) => void
  onToggleMute: () => void
  onMainMenu: () => void
}

export function PauseModal({
  trackName,
  ghostEnabled,
  hasActiveGhost,
  handlingMode,
  isMuted,
  isMultiplayer = false,
  onResume,
  onRestart,
  onToggleGhost,
  onSelectMode,
  onToggleMute,
  onMainMenu,
}: PauseModalProps) {
  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="overlay-card pause-card" role="dialog" aria-modal="true" aria-label="Game Paused">
        <span className="overlay-eyebrow">
          {trackName}
          {isMultiplayer ? ' · LIVE MATCH RUNNING' : ''}
        </span>
        <h2 className="overlay-title pause-title">
          {isMultiplayer ? 'MATCH OPTIONS' : 'PAUSED'}
        </h2>

        <div className="pause-actions">
          <button type="button" className="primary-cta" onClick={onResume}>
            RESUME
          </button>

          {!isMultiplayer && (
            <button type="button" className="secondary-btn" onClick={onRestart}>
              RESTART (R)
            </button>
          )}

          {isMultiplayer ? (
            <button
              type="button"
              className={`secondary-btn pause-toggle-btn ${!isMuted ? 'pause-toggle-btn--on' : ''}`}
              onClick={onToggleMute}
            >
              SOUND: {isMuted ? 'OFF' : 'ON'}
            </button>
          ) : (
            <div className="pause-toggles-grid">
              <button
                type="button"
                className={`secondary-btn pause-toggle-btn ${ghostEnabled ? 'pause-toggle-btn--on' : ''}`}
                onClick={onToggleGhost}
              >
                GHOST: {ghostEnabled ? 'ON' : 'OFF'}
                {!hasActiveGhost && <span className="pause-sub-note"> (NO PB YET)</span>}
              </button>

              <button
                type="button"
                className={`secondary-btn pause-toggle-btn ${!isMuted ? 'pause-toggle-btn--on' : ''}`}
                onClick={onToggleMute}
              >
                SOUND: {isMuted ? 'OFF' : 'ON'}
              </button>
            </div>
          )}

          <div className="mode-switch mode-switch--compact" role="group" aria-label="Handling mode">
            <button
              type="button"
              className={`mode-btn ${handlingMode === 'ARCADE' ? 'mode-btn--active' : ''}`}
              onClick={() => onSelectMode('ARCADE')}
            >
              ARCADE
            </button>
            <button
              type="button"
              className={`mode-btn ${handlingMode === 'PRO' ? 'mode-btn--active' : ''}`}
              onClick={() => onSelectMode('PRO')}
            >
              PRO
            </button>
          </div>

          <button type="button" className="secondary-btn" onClick={onMainMenu}>
            {isMultiplayer ? 'LEAVE MATCH' : 'MAIN MENU'}
          </button>
        </div>
      </div>
    </div>
  )
}
