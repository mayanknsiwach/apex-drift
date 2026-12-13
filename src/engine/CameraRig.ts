import * as THREE from 'three'
import type { CarState, RunPhase } from '../types/game'

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * Track-Flow 3D Hero Camera + Live-3D Title & Garage Showcase Orbits.
 * RACING mode preserves the exact Phase 1.7 Track-Flow 3D angles.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera
  private readonly currentPos = new THREE.Vector3()
  private readonly currentTarget = new THREE.Vector3()
  private camHeading = Math.PI
  private initialized = false
  private currentFov = 54
  private aspect = 16 / 9
  private impactShakeTimer = 0
  private impactShakeDuration = 0.14
  private impactShakeAmplitude = 0
  private impactDownwardBias = 0

  constructor(aspect: number) {
    this.aspect = aspect
    this.camera = new THREE.PerspectiveCamera(54, aspect, 0.5, 2400)
  }

  public setAspect(aspect: number): void {
    this.aspect = aspect
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
  }

  public snapTo(state: CarState, phase: RunPhase): void {
    this.initialized = false
    this.impactShakeTimer = 0
    this.camHeading = Math.atan2(state.currentTangentX, state.currentTangentZ)
    this.update(state, phase, 1 / 60, 0)
  }

  public triggerImpactShake(
    amplitude: number,
    duration = 0.14,
    downwardBias = 0,
  ): void {
    this.impactShakeAmplitude = Math.max(this.impactShakeAmplitude, amplitude)
    this.impactShakeDuration = duration
    this.impactShakeTimer = duration
    this.impactDownwardBias = downwardBias
  }

  public update(
    state: CarState,
    phase: RunPhase,
    dt: number,
    elapsedTime: number,
  ): void {
    const isPortrait = this.aspect < 1.0

    // Live-3D Title Screen & Garage Showroom Orbits
    if (phase === 'TITLE' || phase === 'GARAGE') {
      const isGarage = phase === 'GARAGE'
      const orbitRadius = isGarage
        ? isPortrait
          ? 8.2
          : 6.8
        : isPortrait
          ? 12.8
          : 10.6
      const orbitHeight = isGarage
        ? isPortrait
          ? 3.2
          : 2.5
        : isPortrait
          ? 5.2
          : 4.2
      const orbitSpeed = isGarage ? 0.55 : 0.22
      const baseAngle = isGarage
        ? state.yaw + Math.PI * 0.78 + elapsedTime * orbitSpeed
        : state.yaw + Math.PI * 0.85 + Math.sin(elapsedTime * orbitSpeed) * 0.42

      const desiredX = state.x + Math.sin(baseAngle) * orbitRadius
      const desiredZ = state.z + Math.cos(baseAngle) * orbitRadius
      const desiredY = state.y + orbitHeight

      const lookY = isGarage ? state.y + (isPortrait ? 0.5 : 0.75) : state.y + 1.2
      const desiredTargetX = state.x
      const desiredTargetZ = state.z - (isGarage ? 0 : 4.5)

      const targetFov = isGarage ? (isPortrait ? 54 : 46) : isPortrait ? 60 : 52

      if (!this.initialized) {
        this.currentPos.set(desiredX, desiredY, desiredZ)
        this.currentTarget.set(desiredTargetX, lookY, desiredTargetZ)
        this.currentFov = targetFov
        this.initialized = true
      } else {
        const smooth = 1 - Math.exp(-5.0 * dt)
        this.currentPos.x = lerp(this.currentPos.x, desiredX, smooth)
        this.currentPos.y = lerp(this.currentPos.y, desiredY, smooth)
        this.currentPos.z = lerp(this.currentPos.z, desiredZ, smooth)
        this.currentTarget.x = lerp(this.currentTarget.x, desiredTargetX, smooth)
        this.currentTarget.y = lerp(this.currentTarget.y, lookY, smooth)
        this.currentTarget.z = lerp(this.currentTarget.z, desiredTargetZ, smooth)
      }

      this.currentFov = lerp(this.currentFov, targetFov, 1 - Math.exp(-6.0 * dt))
      if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
        this.camera.fov = this.currentFov
        this.camera.updateProjectionMatrix()
      }

      this.camera.position.copy(this.currentPos)
      this.camera.lookAt(this.currentTarget)
      return
    }

    // Track-Flow 3D Chase Camera (RACING & FINISHED — exact Phase 1.7 tuning)
    const distBehind = isPortrait ? 17.0 : 14.0
    const heightAbove = isPortrait ? 10.2 : 7.5
    const lookAheadDist = isPortrait ? 10.0 : 9.0
    const baseFov = isPortrait ? 62 : 54
    const boostFov = isPortrait ? 70 : 64

    const trackYaw = Math.atan2(state.currentTangentX, state.currentTangentZ)
    const travelBlendDiff = normalizeAngle(state.travelAngle - trackYaw)
    const targetHeading = normalizeAngle(trackYaw + travelBlendDiff * 0.25)

    if (!this.initialized) {
      this.camHeading = targetHeading
    } else {
      const headingDiff = normalizeAngle(targetHeading - this.camHeading)
      this.camHeading = normalizeAngle(
        this.camHeading + headingDiff * Math.min(1, 3.2 * dt),
      )
    }

    const fwdX = Math.sin(this.camHeading)
    const fwdZ = Math.cos(this.camHeading)

    const boostPull = state.isBoosting ? 0.75 : 0
    const desiredX = state.x - fwdX * (distBehind + boostPull)
    const desiredZ = state.z - fwdZ * (distBehind + boostPull)
    const desiredY = Math.max(3.5, state.y + heightAbove)

    const desiredTargetX = state.x + fwdX * lookAheadDist
    const desiredTargetZ = state.z + fwdZ * lookAheadDist
    const desiredTargetY = Math.max(1.2, state.y + 1.2)

    if (!this.initialized) {
      this.currentPos.set(desiredX, desiredY, desiredZ)
      this.currentTarget.set(desiredTargetX, desiredTargetY, desiredTargetZ)
      this.currentFov = baseFov
      this.initialized = true
    } else {
      const posAlpha = 1 - Math.exp(-9.0 * dt)
      const targetAlpha = 1 - Math.exp(-12.0 * dt)
      this.currentPos.x = lerp(this.currentPos.x, desiredX, posAlpha)
      this.currentPos.y = lerp(this.currentPos.y, desiredY, posAlpha * 0.8)
      this.currentPos.z = lerp(this.currentPos.z, desiredZ, posAlpha)

      this.currentTarget.x = lerp(this.currentTarget.x, desiredTargetX, targetAlpha)
      this.currentTarget.y = lerp(this.currentTarget.y, desiredTargetY, targetAlpha)
      this.currentTarget.z = lerp(this.currentTarget.z, desiredTargetZ, targetAlpha)
    }

    const targetFov = state.isBoosting ? boostFov : baseFov
    this.currentFov = lerp(this.currentFov, targetFov, 1 - Math.exp(-7.0 * dt))
    if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov
      this.camera.updateProjectionMatrix()
    }

    let shakeX = 0
    let shakeY = 0
    if (state.isBoosting && phase === 'RACING') {
      shakeX = Math.sin(elapsedTime * 54) * 0.075
      shakeY = Math.cos(elapsedTime * 68) * 0.06
    }

    if (this.impactShakeTimer > 0) {
      this.impactShakeTimer = Math.max(0, this.impactShakeTimer - dt)
      const progress = 1 - this.impactShakeTimer / Math.max(0.01, this.impactShakeDuration)
      const decay = 1 - progress
      const amp = this.impactShakeAmplitude * decay
      shakeX += Math.sin(elapsedTime * 92) * amp
      shakeY +=
        Math.cos(elapsedTime * 110) * amp * 0.65 -
        this.impactDownwardBias * this.impactShakeAmplitude * Math.sin(progress * Math.PI)
      if (this.impactShakeTimer <= 0) {
        this.impactShakeAmplitude = 0
        this.impactDownwardBias = 0
      }
    }

    this.camera.position.set(
      this.currentPos.x + shakeX,
      this.currentPos.y + shakeY,
      this.currentPos.z,
    )
    this.camera.lookAt(this.currentTarget)
  }
}
