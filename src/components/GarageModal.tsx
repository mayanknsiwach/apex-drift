import {
  CARS,
  createStockUpgrades,
  getCarDefinition,
  getMinCoinShortfallForGarageAction,
  getUpgradeCost,
  MAX_UPGRADE_LEVEL,
  UPGRADE_META,
} from '../config/cars'
import type { CarId, SaveData, UpgradeCategory } from '../types/game'
import { getTotalStarCount, MAX_TOTAL_STARS } from '../utils/storage'

interface GarageModalProps {
  previewCarId: CarId
  saveData: SaveData
  canShowRewardedAd?: boolean
  isAdLoading?: boolean
  onWatchRewardedAd?: () => void
  onPreviewCar: (carId: CarId) => void
  onEquipCar: (carId: CarId) => void
  onUnlockCar: (carId: CarId, cost: number) => void
  onUpgradeCar: (carId: CarId, category: UpgradeCategory, cost: number) => void
  onToggleGoldFinish: () => void
  onBack: () => void
}

export function GarageModal({
  previewCarId,
  saveData,
  canShowRewardedAd = false,
  isAdLoading = false,
  onWatchRewardedAd,
  onPreviewCar,
  onEquipCar,
  onUnlockCar,
  onUpgradeCar,
  onToggleGoldFinish,
  onBack,
}: GarageModalProps) {
  const car = getCarDefinition(previewCarId)
  const currentIdx = CARS.findIndex((c) => c.id === previewCarId)
  const isUnlocked = saveData.unlockedCarIds.includes(car.id)
  const isEquipped = saveData.selectedCarId === car.id
  const canAfford = saveData.totalCoins >= car.price

  const carUpgrades = saveData.upgrades[car.id] ?? createStockUpgrades()
  const totalStars = getTotalStarCount(saveData.trackStars)
  const shortfall = getMinCoinShortfallForGarageAction(saveData, car.id)
  const highlightRewardAd = shortfall !== null && shortfall <= 50

  const speedBoost = Math.round(carUpgrades.engine * 3.5)
  const driftBoost = Math.round(carUpgrades.tires * 3.5)
  const boostBoost = Math.round(carUpgrades.turbo * 3.5)

  const effectiveSpeed = Math.min(100, car.stats.speed + speedBoost)
  const effectiveDrift = Math.min(100, car.stats.drift + driftBoost)
  const effectiveBoost = Math.min(100, car.stats.boost + boostBoost)

  const handleStep = (delta: number) => {
    const nextIdx = (currentIdx + delta + CARS.length) % CARS.length
    onPreviewCar(CARS[nextIdx].id)
  }

  return (
    <div className="garage-shell" role="dialog" aria-modal="true" aria-label="3D Garage">
      <div className="garage-top-bar">
        <button type="button" className="panel-back-btn" onClick={onBack}>
          BACK
        </button>
        <div className="hud-pill garage-title-pill">LIVE 3D GARAGE</div>
        <div className="garage-top-right">
          <span className="stars-summary-badge" aria-label={`Mastery stars ${totalStars} of ${MAX_TOTAL_STARS}`}>
            ★ {totalStars} / {MAX_TOTAL_STARS}
          </span>
          <div className="coin-wallet-pill">
            <span className="coin-icon" aria-hidden="true" />
            <span>{saveData.totalCoins}</span>
          </div>
        </div>
      </div>

      {/* Bottom showroom card leaving upper/center 3D car showcase completely open */}
      <div className="garage-card">
        <div className="garage-tabs">
          {CARS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`garage-tab-btn ${item.id === previewCarId ? 'garage-tab-btn--active' : ''}`}
              onClick={() => onPreviewCar(item.id)}
            >
              {item.name.split(' ')[0]}
            </button>
          ))}
        </div>

        <div className="garage-header-row">
          <button
            type="button"
            className="garage-arrow-btn"
            aria-label="Previous car"
            onClick={() => handleStep(-1)}
          >
            ‹
          </button>
          <div className="garage-car-identity">
            <h2 className="garage-car-name">{car.name}</h2>
            <p className="garage-car-tagline">{car.tagline}</p>
          </div>
          <button
            type="button"
            className="garage-arrow-btn"
            aria-label="Next car"
            onClick={() => handleStep(1)}
          >
            ›
          </button>
        </div>

        <div className="stat-bars">
          <div className="stat-row">
            <span className="stat-label">SPEED</span>
            <div className="stat-track">
              <div
                className="stat-fill stat-fill--upgrade"
                style={{ width: `${effectiveSpeed}%` }}
              />
              <div className="stat-fill" style={{ width: `${car.stats.speed}%` }} />
            </div>
            <span className="stat-num">{effectiveSpeed}</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">DRIFT</span>
            <div className="stat-track">
              <div
                className="stat-fill stat-fill--upgrade"
                style={{ width: `${effectiveDrift}%` }}
              />
              <div className="stat-fill" style={{ width: `${car.stats.drift}%` }} />
            </div>
            <span className="stat-num">{effectiveDrift}</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">BOOST</span>
            <div className="stat-track">
              <div
                className="stat-fill stat-fill--upgrade"
                style={{ width: `${effectiveBoost}%` }}
              />
              <div className="stat-fill" style={{ width: `${car.stats.boost}%` }} />
            </div>
            <span className="stat-num">{effectiveBoost}</span>
          </div>
        </div>

        <div className="upgrade-grid" aria-label="Car performance upgrades">
          {UPGRADE_META.map((meta) => {
            const level = carUpgrades[meta.key]
            const cost = getUpgradeCost(level)
            const canBuy = isUnlocked && cost !== null && saveData.totalCoins >= cost

            return (
              <div key={meta.key} className="upgrade-row">
                <div className="upgrade-meta">
                  <div className="upgrade-title-line">
                    <span className="upgrade-name">{meta.label}</span>
                    <span className="upgrade-lvl-tag">
                      LVL {level}/{MAX_UPGRADE_LEVEL}
                    </span>
                  </div>
                  <div className="upgrade-segs" aria-hidden="true">
                    {[0, 1, 2, 3].map((idx) => (
                      <span
                        key={idx}
                        className={`upgrade-seg ${idx < level ? 'upgrade-seg--filled' : ''}`}
                      />
                    ))}
                  </div>
                </div>

                {!isUnlocked ? (
                  <span className="upgrade-locked-pill">LOCKED</span>
                ) : cost === null ? (
                  <span className="upgrade-max-pill">MAXED</span>
                ) : (
                  <button
                    type="button"
                    className="upgrade-buy-btn"
                    disabled={!canBuy}
                    title={meta.bonusDesc}
                    onClick={() => onUpgradeCar(car.id, meta.key, cost)}
                  >
                    UPGRADE · {cost}
                  </button>
                )}
              </div>
            )
          })}
        </div>

        <div className="apex-gold-bar">
          <div className="apex-gold-info">
            <span className="apex-gold-swatch" aria-hidden="true" />
            <div className="apex-gold-copy">
              <span className="apex-gold-title">APEX GOLD FINISH</span>
              <span className="apex-gold-sub">
                {saveData.goldFinishUnlocked
                  ? 'Metallic Sunburst Paint Unlocked'
                  : `UNLOCK AT 15 ★ (${totalStars}/${MAX_TOTAL_STARS})`}
              </span>
            </div>
          </div>
          {saveData.goldFinishUnlocked ? (
            <button
              type="button"
              className={`apex-gold-toggle ${saveData.useGoldFinish ? 'apex-gold-toggle--on' : ''}`}
              onClick={onToggleGoldFinish}
              aria-pressed={saveData.useGoldFinish}
            >
              {saveData.useGoldFinish ? 'GOLD ON' : 'GOLD OFF'}
            </button>
          ) : (
            <span className="apex-gold-lock-tag">15 ★ REWARD</span>
          )}
        </div>

        {isEquipped ? (
          <button type="button" className="equipped-btn" disabled>
            EQUIPPED
          </button>
        ) : isUnlocked ? (
          <button
            type="button"
            className="primary-cta"
            onClick={() => onEquipCar(car.id)}
          >
            EQUIP
          </button>
        ) : (
          <button
            type="button"
            className="unlock-coin-btn unlock-coin-btn--full"
            disabled={!canAfford}
            onClick={() => onUnlockCar(car.id, car.price)}
          >
            UNLOCK ({car.price} COINS)
          </button>
        )}

        {canShowRewardedAd && onWatchRewardedAd && (
          <button
            type="button"
            className={`reward-ad-btn ${highlightRewardAd ? 'reward-ad-btn--highlight' : ''}`}
            disabled={isAdLoading}
            onClick={onWatchRewardedAd}
          >
            {isAdLoading
              ? 'LOADING AD...'
              : highlightRewardAd
                ? '+50 COINS (AD) · UNLOCK NEXT UPGRADE!'
                : '+50 COINS (AD)'}
          </button>
        )}
      </div>
    </div>
  )
}
