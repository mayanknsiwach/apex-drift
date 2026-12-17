import type { DailyMissionMetric, SaveData } from '../types/game'
import {
  DAILY_CHEST_BONUS,
  DAILY_STREAK_REWARDS,
  getCompletedMissionCount,
  getDailyRewardForDay,
  getNextDailyRewardTeaser,
  isDailyChestReady,
} from '../utils/dailySystem'

interface DailyModalProps {
  saveData: SaveData
  onClaimStreak: () => void
  onClaimMission: (missionId: DailyMissionMetric) => void
  onClaimChest: () => void
  onClose: () => void
}

export function DailyModal({
  saveData,
  onClaimStreak,
  onClaimMission,
  onClaimChest,
  onClose,
}: DailyModalProps) {
  const currentReward = getDailyRewardForDay(saveData.dailyStreak)
  const nextReward = getNextDailyRewardTeaser(saveData.dailyStreak)
  const completedCount = getCompletedMissionCount(saveData.dailyMissions)
  const chestReady = isDailyChestReady(saveData.dailyMissions)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="panel-shell daily-panel-shell"
        role="dialog"
        aria-modal="true"
        aria-label="Daily Rewards and Missions"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <div>
            <span className="overlay-eyebrow">DAILY RETENTION & REWARDS</span>
            <h2 className="panel-title">7-DAY STREAK & MISSIONS</h2>
          </div>
          <div className="panel-header-right">
            <div className="coin-wallet-pill">
              <span className="coin-icon" aria-hidden="true" />
              <span>{saveData.totalCoins}</span>
            </div>
            <button type="button" className="panel-back-btn" onClick={onClose}>
              BACK
            </button>
          </div>
        </div>

        {/* 7-Day Streak Section */}
        <div className="daily-section-card">
          <div className="daily-section-head">
            <span className="daily-section-title">
              DAY {saveData.dailyStreak} OF 7 STREAK
            </span>
            <span className="daily-tomorrow-pill">
              COME BACK TOMORROW: {nextReward.fullLabel}
            </span>
          </div>

          <div className="streak-rail">
            {DAILY_STREAK_REWARDS.map((item) => {
              const isPast =
                item.day < saveData.dailyStreak ||
                (item.day === saveData.dailyStreak && saveData.claimedToday)
              const isToday = item.day === saveData.dailyStreak
              return (
                <div
                  key={item.day}
                  className={`streak-day-cell ${isToday ? 'streak-day-cell--today' : ''} ${isPast ? 'streak-day-cell--claimed' : ''}`}
                >
                  <span className="streak-day-num">D{item.day}</span>
                  <span className="streak-day-val">{item.shortLabel}</span>
                  {isPast && <span className="streak-day-check">✓</span>}
                </div>
              )
            })}
          </div>

          {!saveData.claimedToday ? (
            <button
              type="button"
              className="primary-cta daily-claim-cta"
              onClick={onClaimStreak}
            >
              CLAIM DAY {saveData.dailyStreak}: {currentReward.fullLabel}
            </button>
          ) : (
            <div className="daily-claimed-note">
              DAY {saveData.dailyStreak} CLAIMED! COME BACK TOMORROW FOR{' '}
              <strong>{nextReward.fullLabel}</strong>
            </div>
          )}
        </div>

        {/* 3 Rotating Daily Missions + 100 Coin Bonus Chest */}
        <div className="daily-section-card">
          <div className="daily-section-head">
            <span className="daily-section-title">
              TODAY&apos;S MISSIONS ({completedCount}/3)
            </span>
            <span className="daily-chest-tag">
              3/3 CHEST: +{DAILY_CHEST_BONUS} COINS
            </span>
          </div>

          <div className="missions-list">
            {saveData.dailyMissions.missions.map((m) => {
              const pct = Math.min(100, Math.round((m.progress / m.target) * 100))
              const canClaim = m.progress >= m.target && !m.claimed
              return (
                <div
                  key={m.id}
                  className={`mission-row ${m.progress >= m.target ? 'mission-row--done' : ''}`}
                >
                  <div className="mission-info">
                    <div className="mission-top-line">
                      <span className="mission-label">{m.label}</span>
                      <span className="mission-prog-num">
                        {Math.min(m.progress, m.target)}/{m.target}
                      </span>
                    </div>
                    <div className="mission-bar-bg">
                      <div className="mission-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  {m.claimed ? (
                    <span className="mission-claimed-pill">CLAIMED</span>
                  ) : canClaim ? (
                    <button
                      type="button"
                      className="mission-claim-btn"
                      onClick={() => onClaimMission(m.id)}
                    >
                      CLAIM +{m.rewardCoins}!
                    </button>
                  ) : (
                    <span className="mission-reward-pill">+{m.rewardCoins}</span>
                  )}
                </div>
              )
            })}
          </div>

          {saveData.dailyMissions.chestClaimed ? (
            <div className="daily-claimed-note">
              DAILY BONUS CHEST CLAIMED (+{DAILY_CHEST_BONUS} COINS)!
            </div>
          ) : (
            <button
              type="button"
              className={`daily-chest-btn ${chestReady ? 'daily-chest-btn--ready' : ''}`}
              disabled={!chestReady}
              onClick={onClaimChest}
            >
              {chestReady
                ? `OPEN DAILY BONUS CHEST (+${DAILY_CHEST_BONUS} COINS)`
                : `COMPLETE ALL 3 MISSIONS FOR +${DAILY_CHEST_BONUS} BONUS`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
