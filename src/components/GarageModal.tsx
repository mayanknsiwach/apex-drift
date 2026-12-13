import { CARS, getCarDefinition } from '../config/cars'
import type { CarId, SaveData } from '../types/game'

interface GarageModalProps {
  previewCarId: CarId
  saveData: SaveData
  canShowRewardedAd?: boolean
  isAdLoading?: boolean
  onWatchRewardedAd?: () => void
  onPreviewCar: (carId: CarId) => void
  onEquipCar: (carId: CarId) => void
  onUnlockCar: (carId: CarId, cost: number) => void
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
  onBack,
}: GarageModalProps) {
  const car = getCarDefinition(previewCarId)
  const currentIdx = CARS.findIndex((c) => c.id === previewCarId)
  const isUnlocked = saveData.unlockedCarIds.includes(car.id)
  const isEquipped = saveData.selectedCarId === car.id
  const canAfford = saveData.totalCoins >= car.price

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
        <div className="coin-wallet-pill">
          <span className="coin-icon" aria-hidden="true" />
          <span>{saveData.totalCoins}</span>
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
              <div className="stat-fill" style={{ width: `${car.stats.speed}%` }} />
            </div>
            <span className="stat-num">{car.stats.speed}</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">DRIFT</span>
            <div className="stat-track">
              <div className="stat-fill" style={{ width: `${car.stats.drift}%` }} />
            </div>
            <span className="stat-num">{car.stats.drift}</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">BOOST</span>
            <div className="stat-track">
              <div className="stat-fill" style={{ width: `${car.stats.boost}%` }} />
            </div>
            <span className="stat-num">{car.stats.boost}</span>
          </div>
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
            className="reward-ad-btn"
            disabled={isAdLoading}
            onClick={onWatchRewardedAd}
          >
            {isAdLoading ? 'LOADING AD...' : '+50 COINS (AD)'}
          </button>
        )}
      </div>
    </div>
  )
}
