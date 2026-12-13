export type CrazyGamesEnvironment = 'crazygames' | 'local' | 'disabled'

interface CrazyGamesAdCallbacks {
  adStarted?: () => void
  adFinished?: () => void
  adError?: (error: unknown, errorData?: unknown) => void
}

interface CrazyGamesSDK {
  environment?: CrazyGamesEnvironment
  init: () => Promise<void>
  game?: {
    sdkGameLoadingStart?: () => void
    sdkGameLoadingStop?: () => void
    gameplayStart?: () => void
    gameplayStop?: () => void
    inviteLink?: (params: Record<string, string>) => string
    getInviteParam?: (key: string) => string | null
  }
  ad?: {
    requestAd?: (adType: 'midgame' | 'rewarded', callbacks: CrazyGamesAdCallbacks) => void
    hasAdblock?: () => Promise<boolean>
  }
  data?: {
    getItem?: (key: string) => string | null
    setItem?: (key: string, value: string) => void
  }
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDK
    }
  }
}

export interface CrazyGamesStatus {
  initialized: boolean
  isCrazyGamesEnv: boolean
  hasAdblock: boolean
  environment: CrazyGamesEnvironment
}

let status: CrazyGamesStatus = {
  initialized: false,
  isCrazyGamesEnv: false,
  hasAdblock: false,
  environment: 'disabled',
}

let initPromise: Promise<CrazyGamesStatus> | null = null
let sceneReadyFlag = false
let loadingStopSent = false
let gameplayActive = false

function flushLoadingStopIfReady(): void {
  if (
    !status.initialized ||
    !status.isCrazyGamesEnv ||
    !sceneReadyFlag ||
    loadingStopSent
  ) {
    return
  }
  loadingStopSent = true
  try {
    window.CrazyGames?.SDK?.game?.sdkGameLoadingStop?.()
  } catch {
    // Ignore SDK telemetry errors
  }
}

export function getCrazyGamesStatus(): CrazyGamesStatus {
  return status
}

export function initCrazyGamesSdk(): Promise<CrazyGamesStatus> {
  if (initPromise) return initPromise

  initPromise = (async () => {
    const sdk = typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined
    if (!sdk || typeof sdk.init !== 'function') {
      status = {
        initialized: false,
        isCrazyGamesEnv: false,
        hasAdblock: false,
        environment: 'disabled',
      }
      return status
    }

    try {
      await sdk.init()
    } catch {
      status = {
        initialized: false,
        isCrazyGamesEnv: false,
        hasAdblock: false,
        environment: 'disabled',
      }
      return status
    }

    const env: CrazyGamesEnvironment = sdk.environment ?? 'disabled'
    const hostMatches =
      typeof window !== 'undefined' &&
      window.location.hostname.toLowerCase().includes('crazygames')
    const isCrazyGamesEnv = env !== 'disabled' || hostMatches

    let hasAdblock = false
    if (isCrazyGamesEnv) {
      try {
        sdk.game?.sdkGameLoadingStart?.()
      } catch {
        // Ignore SDK telemetry errors
      }
      if (sdk.ad?.hasAdblock) {
        try {
          hasAdblock = Boolean(await sdk.ad.hasAdblock())
        } catch {
          hasAdblock = false
        }
      }
    }

    status = {
      initialized: true,
      isCrazyGamesEnv,
      hasAdblock,
      environment: env,
    }

    flushLoadingStopIfReady()
    return status
  })()

  return initPromise
}

export function notifySceneReady(): void {
  sceneReadyFlag = true
  flushLoadingStopIfReady()
}

export function cgGameplayStart(): void {
  if (!status.isCrazyGamesEnv || gameplayActive) return
  gameplayActive = true
  try {
    window.CrazyGames?.SDK?.game?.gameplayStart?.()
  } catch {
    // Ignore SDK telemetry errors
  }
}

export function cgGameplayStop(): void {
  if (!status.isCrazyGamesEnv || !gameplayActive) return
  gameplayActive = false
  try {
    window.CrazyGames?.SDK?.game?.gameplayStop?.()
  } catch {
    // Ignore SDK telemetry errors
  }
}

export function cgGetInviteParam(key: string): string | null {
  if (!status.isCrazyGamesEnv) return null
  try {
    const val = window.CrazyGames?.SDK?.game?.getInviteParam?.(key)
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim()
    }
    return null
  } catch {
    return null
  }
}

export function cgCreateInviteLink(params: Record<string, string>): string | null {
  if (!status.isCrazyGamesEnv) return null
  try {
    const url = window.CrazyGames?.SDK?.game?.inviteLink?.(params)
    return typeof url === 'string' && url.length > 0 ? url : null
  } catch {
    return null
  }
}

export function cgDataGetItem(key: string): string | null {
  if (!status.isCrazyGamesEnv) return null
  try {
    const val = window.CrazyGames?.SDK?.data?.getItem?.(key)
    return typeof val === 'string' ? val : null
  } catch {
    return null
  }
}

export function cgDataSetItem(key: string, value: string): void {
  if (!status.isCrazyGamesEnv) return
  try {
    window.CrazyGames?.SDK?.data?.setItem?.(key, value)
  } catch {
    // Ignore SDK storage errors
  }
}

function requestAdInternal(
  adType: 'midgame' | 'rewarded',
  onPause: () => void,
  onResume: () => void,
): Promise<boolean> {
  if (!status.isCrazyGamesEnv || status.hasAdblock) {
    return Promise.resolve(false)
  }
  const requestAdFn = window.CrazyGames?.SDK?.ad?.requestAd
  if (typeof requestAdFn !== 'function') {
    return Promise.resolve(false)
  }

  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (success: boolean) => {
      if (settled) return
      settled = true
      try {
        onResume()
      } catch {
        // Never allow resume errors to propagate
      }
      resolve(success)
    }

    try {
      onPause()
      requestAdFn(adType, {
        adStarted: () => {
          onPause()
        },
        adFinished: () => {
          finish(true)
        },
        adError: () => {
          finish(false)
        },
      })
    } catch {
      finish(false)
    }
  })
}

export function cgRequestMidgameAd(
  onPause: () => void,
  onResume: () => void,
): Promise<boolean> {
  return requestAdInternal('midgame', onPause, onResume)
}

export function cgRequestRewardedAd(
  onPause: () => void,
  onResume: () => void,
): Promise<boolean> {
  return requestAdInternal('rewarded', onPause, onResume)
}
