import * as THREE from 'three'
import type { InputState } from '../types/game'

export type TouchAction = 'left' | 'right' | 'drift' | 'boost' | 'throttle' | 'brake'

export class InputManager {
  private readonly keysDown = new Set<string>()
  private readonly touchPointers = new Map<number, TouchAction>()
  private readonly onRestartRequested: () => void
  private readonly onMuteToggleRequested: () => void
  private readonly onPauseToggleRequested: () => void
  private readonly canvas: HTMLCanvasElement
  private readonly camera: THREE.Camera
  private readonly targetWindow: Window

  private readonly raycaster = new THREE.Raycaster()
  private readonly ndc = new THREE.Vector2()
  private aimPointerId: number | null = null
  private aimClientX = 0
  private aimClientY = 0
  private aimOriginX = 0
  private aimOriginY = 12
  private aimOriginZ = 0

  constructor(
    canvas: HTMLCanvasElement,
    camera: THREE.Camera,
    onRestartRequested: () => void,
    onMuteToggleRequested: () => void = () => {},
    onPauseToggleRequested: () => void = () => {},
    targetWindow: Window = window,
  ) {
    this.canvas = canvas
    this.camera = camera
    this.onRestartRequested = onRestartRequested
    this.onMuteToggleRequested = onMuteToggleRequested
    this.onPauseToggleRequested = onPauseToggleRequested
    this.targetWindow = targetWindow

    this.targetWindow.addEventListener('keydown', this.handleKeyDown)
    this.targetWindow.addEventListener('keyup', this.handleKeyUp)
    this.targetWindow.addEventListener('blur', this.handleWindowBlur)

    this.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown)
    this.canvas.addEventListener('pointermove', this.handleCanvasPointerMove)
    this.canvas.addEventListener('pointerup', this.handleCanvasPointerEnd)
    this.canvas.addEventListener('pointercancel', this.handleCanvasPointerEnd)
  }

  public setAimOrigin(x: number, y: number, z: number): void {
    this.aimOriginX = x
    this.aimOriginY = y
    this.aimOriginZ = z
  }

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    if (e.target !== this.canvas) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    this.aimPointerId = e.pointerId
    this.aimClientX = e.clientX
    this.aimClientY = e.clientY
    try {
      this.canvas.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events where capture is unavailable
    }
  }

  private handleCanvasPointerMove = (e: PointerEvent): void => {
    if (this.aimPointerId !== e.pointerId) return
    this.aimClientX = e.clientX
    this.aimClientY = e.clientY
  }

  private handleCanvasPointerEnd = (e: PointerEvent): void => {
    if (this.aimPointerId === e.pointerId) {
      this.aimPointerId = null
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
    ) {
      return
    }

    const code = e.code
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault()
    }

    if (code === 'KeyR' && !e.repeat) {
      this.onRestartRequested()
      return
    }

    if (code === 'KeyM' && !e.repeat) {
      this.onMuteToggleRequested()
      return
    }

    if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
      this.onPauseToggleRequested()
      return
    }

    this.keysDown.add(code)
  }

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code)
  }

  private handleWindowBlur = (): void => {
    this.keysDown.clear()
    this.touchPointers.clear()
    this.aimPointerId = null
  }

  public setTouchPointer(pointerId: number, action: TouchAction | null): void {
    if (action === null) {
      this.touchPointers.delete(pointerId)
    } else {
      this.touchPointers.set(pointerId, action)
    }
  }

  public clearTouchPointers(): void {
    this.touchPointers.clear()
  }

  private computeAimTarget(): { x: number; z: number } | null {
    if (this.aimPointerId === null) return null

    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null

    const ndcX = ((this.aimClientX - rect.left) / rect.width) * 2 - 1
    const ndcY = -((this.aimClientY - rect.top) / rect.height) * 2 + 1
    this.ndc.set(ndcX, ndcY)
    this.raycaster.setFromCamera(this.ndc, this.camera)

    const { origin, direction } = this.raycaster.ray

    // Intersect horizontal plane y = car.y when ray points noticeably downward
    if (direction.y < -0.025) {
      const t = (this.aimOriginY - origin.y) / direction.y
      if (t > 0 && t < 160) {
        return {
          x: origin.x + direction.x * t,
          z: origin.z + direction.z * t,
        }
      }
    }

    // Horizon / sky drag fallback: project 28 units ahead in horizontal ray direction
    const horizLen = Math.hypot(direction.x, direction.z)
    if (horizLen > 1e-4) {
      return {
        x: this.aimOriginX + (direction.x / horizLen) * 28,
        z: this.aimOriginZ + (direction.z / horizLen) * 28,
      }
    }

    return null
  }

  public getInputState(): InputState {
    let touchLeft = false
    let touchRight = false
    let touchDrift = false
    let touchBoost = false
    let touchThrottle = false
    let touchBrake = false

    for (const action of this.touchPointers.values()) {
      switch (action) {
        case 'left':
          touchLeft = true
          break
        case 'right':
          touchRight = true
          break
        case 'drift':
          touchDrift = true
          break
        case 'boost':
          touchBoost = true
          break
        case 'throttle':
          touchThrottle = true
          break
        case 'brake':
          touchBrake = true
          break
      }
    }

    const keyLeft = this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')
    const keyRight = this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')
    const keyThrottle = this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')
    const keyBrake = this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')
    const keyDrift = this.keysDown.has('Space')
    const keyBoost =
      this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight')

    const left = keyLeft || touchLeft
    const right = keyRight || touchRight
    const steer = (left ? 1 : 0) - (right ? 1 : 0)

    return {
      steer,
      throttle: keyThrottle || touchThrottle ? 1 : 0,
      brake: keyBrake || touchBrake ? 1 : 0,
      drift: keyDrift || touchDrift,
      boost: keyBoost || touchBoost,
      aimTarget: this.computeAimTarget(),
    }
  }

  public dispose(): void {
    this.targetWindow.removeEventListener('keydown', this.handleKeyDown)
    this.targetWindow.removeEventListener('keyup', this.handleKeyUp)
    this.targetWindow.removeEventListener('blur', this.handleWindowBlur)
    this.canvas.removeEventListener('pointerdown', this.handleCanvasPointerDown)
    this.canvas.removeEventListener('pointermove', this.handleCanvasPointerMove)
    this.canvas.removeEventListener('pointerup', this.handleCanvasPointerEnd)
    this.canvas.removeEventListener('pointercancel', this.handleCanvasPointerEnd)
    this.keysDown.clear()
    this.touchPointers.clear()
    this.aimPointerId = null
  }
}
