import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { InputManager, TouchAction } from '../engine/InputManager'
import type { HandlingMode } from '../types/game'

interface MobileControlsProps {
  inputManager: InputManager
  boostCharge: number
  isBoosting: boolean
  handlingMode: HandlingMode
  showArrows: boolean
}

interface TouchButtonProps {
  action: TouchAction
  className: string
  ariaLabel: string
  children: React.ReactNode
  onActivate: (pointerId: number, action: TouchAction) => void
  onRelease: (pointerId: number, action: TouchAction) => void
  isActive: boolean
}

function TouchButton({
  action,
  className,
  ariaLabel,
  children,
  onActivate,
  onRelease,
  isActive,
}: TouchButtonProps) {
  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events where pointer capture is unavailable
    }
    onActivate(e.pointerId, action)
  }

  const handlePointerEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    onRelease(e.pointerId, action)
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className={`${className} ${isActive ? 'touch-btn--pressed' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  )
}

export function MobileControls({
  inputManager,
  boostCharge,
  isBoosting,
  handlingMode,
  showArrows,
}: MobileControlsProps) {
  const activeMapRef = useRef<Map<number, TouchAction>>(new Map())
  const [activeActions, setActiveActions] = useState<Record<TouchAction, boolean>>({
    left: false,
    right: false,
    drift: false,
    boost: false,
    throttle: false,
    brake: false,
  })

  const syncActiveFlags = useCallback(() => {
    const next: Record<TouchAction, boolean> = {
      left: false,
      right: false,
      drift: false,
      boost: false,
      throttle: false,
      brake: false,
    }
    for (const action of activeMapRef.current.values()) {
      next[action] = true
    }
    setActiveActions(next)
  }, [])

  const handleActivate = useCallback(
    (pointerId: number, action: TouchAction) => {
      activeMapRef.current.set(pointerId, action)
      inputManager.setTouchPointer(pointerId, action)
      syncActiveFlags()
    },
    [inputManager, syncActiveFlags],
  )

  const handleRelease = useCallback(
    (pointerId: number, action: TouchAction) => {
      if (activeMapRef.current.get(pointerId) === action) {
        activeMapRef.current.delete(pointerId)
        inputManager.setTouchPointer(pointerId, null)
        syncActiveFlags()
      }
    },
    [inputManager, syncActiveFlags],
  )

  useEffect(() => {
    const map = activeMapRef.current
    return () => {
      map.clear()
      inputManager.clearTouchPointers()
    }
  }, [inputManager])

  const boostReady = boostCharge >= 20 || isBoosting

  return (
    <div className="mobile-controls">
      {/* Optional Left/Right arrow fallback cluster (toggled via TOUCH UI) */}
      {showArrows && (
        <div className="mobile-cluster-left">
          <TouchButton
            action="left"
            className="touch-btn"
            ariaLabel="Steer Left"
            isActive={activeActions.left}
            onActivate={handleActivate}
            onRelease={handleRelease}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </TouchButton>

          <TouchButton
            action="right"
            className="touch-btn"
            ariaLabel="Steer Right"
            isActive={activeActions.right}
            onActivate={handleActivate}
            onRelease={handleRelease}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </TouchButton>
        </div>
      )}

      {/* Bottom-right: Single clean BOOST button (+ optional PRO Gas/Brake when arrows active) */}
      <div className="mobile-cluster-right">
        {showArrows && handlingMode === 'PRO' && (
          <div className="mobile-row">
            <TouchButton
              action="brake"
              className="touch-btn touch-btn--mini touch-btn--drift"
              ariaLabel="Brake"
              isActive={activeActions.brake}
              onActivate={handleActivate}
              onRelease={handleRelease}
            >
              BRAKE
            </TouchButton>
            <TouchButton
              action="throttle"
              className="touch-btn touch-btn--mini"
              ariaLabel="Gas"
              isActive={activeActions.throttle}
              onActivate={handleActivate}
              onRelease={handleRelease}
            >
              GAS
            </TouchButton>
          </div>
        )}

        <div className="mobile-row">
          {showArrows && (
            <TouchButton
              action="drift"
              className="touch-btn touch-btn--drift"
              ariaLabel="Wide Drift"
              isActive={activeActions.drift}
              onActivate={handleActivate}
              onRelease={handleRelease}
            >
              WHIP
            </TouchButton>
          )}

          <TouchButton
            action="boost"
            className={`touch-btn ${boostReady ? 'touch-btn--boost-ready' : 'touch-btn--boost'}`}
            ariaLabel="Boost"
            isActive={activeActions.boost}
            onActivate={handleActivate}
            onRelease={handleRelease}
          >
            BOOST
          </TouchButton>
        </div>
      </div>
    </div>
  )
}
