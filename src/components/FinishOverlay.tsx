import { TRACKS } from '../config/tracks'
import type {
  DailyMissionMetric,
  GhostRecording,
  HudTelemetry,
  MedalTier,
  SaveData,
  SinglePlayerMode,
  TrackStarKey,
  TrackStarsEntry,
} from '../types/game'
import {
  DAILY_CHEST_BONUS,
  getDailyRewardForDay,
  getNextDailyRewardTeaser,
  isDailyChestReady,
} from '../utils/dailySystem'
import { formatRaceTime } from '../utils/format'
import { getMedalBonus, MAX_TOTAL_STARS } from '../utils/storage'

interface FinishOverlayProps {
  telemetry: HudTelemetry
  saveData: SaveData
  medal: MedalTier
  isNewBest: boolean
  isEndless: boolean
  endlessCheckpoints: number
  isNewBestEndless: boolean
  unlockedNextTrackId: string | null
  activeChallenge: GhostRecording | null
  comboScore: number
  comboCoins: number
  aiPlacementRank: number | null
  aiCoins: number
  trackStars: TrackStarsEntry
  newlyEarnedStars: TrackStarKey[]
  starCoins: number
  totalStars: number
  hasDoubledCoins: boolean
  hasAffordableUpgradeOrCar: boolean
  singlePlayerMode: SinglePlayerMode
  hasShareableGhost: boolean
  sharedChallengeUrl: string | null
  hideExternalChallengeShare?: boolean
  canShowRewardedAd?: boolean
  isAdLoading?: boolean
  onDoubleCoinsRewarded?: (baseCoins: number) => void
  onClaimDailyStreak: () => void
  onClaimMission: (missionId: DailyMissionMetric) => void
  onClaimChest: () => void
  onSelectSinglePlayerMode: (mode: SinglePlayerMode) => void
  onShareChallenge: () => void
  onNextTrack: (trackId: string) => void
  onRestart: () => void
  onOpenGarage: () => void
  onMenu: () => void
}

function formatRankLabel(rank: number): string {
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

function formatMedalLabel(medal: MedalTier): { label: string; tierClass: string } {
  switch (medal) {
    case 'GOLD':
      return { label: 'GOLD MEDAL', tierClass: 'gold' }
    case 'SILVER':
      return { label: 'SILVER MEDAL', tierClass: 'silver' }
    case 'BRONZE':
      return { label: 'BRONZE MEDAL', tierClass: 'bronze' }
    default:
      return { label: 'FINISH COMPLETE', tierClass: 'none' }
  }
}

export function FinishOverlay({
  telemetry,
  saveData,
  medal,
  isNewBest,
  isEndless,
  endlessCheckpoints,
  isNewBestEndless,
  unlockedNextTrackId,
  activeChallenge,
  comboScore,
  comboCoins,
  aiPlacementRank,
  aiCoins,
  trackStars,
  newlyEarnedStars,
  starCoins,
  totalStars,
  hasDoubledCoins,
  hasAffordableUpgradeOrCar,
  singlePlayerMode,
  hasShareableGhost,
  sharedChallengeUrl,
  hideExternalChallengeShare = false,
  canShowRewardedAd = false,
  isAdLoading = false,
  onDoubleCoinsRewarded,
  onClaimDailyStreak,
  onClaimMission,
  onClaimChest,
  onSelectSinglePlayerMode,
  onShareChallenge,
  onNextTrack,
  onRestart,
  onOpenGarage,
  onMenu,
}: FinishOverlayProps) {
  const finalTime = telemetry.finishTime ?? telemetry.elapsedTime
  const badge = formatMedalLabel(medal)
  const medalBonus = isEndless ? 0 : getMedalBonus(medal)
  const endlessCpCoins = isEndless ? endlessCheckpoints * 10 : 0
  const totalAwarded = isEndless
    ? endlessCpCoins + comboCoins + telemetry.coinsCollected
    : telemetry.coinsCollected + medalBonus + comboCoins + aiCoins + starCoins
  const displayTotal = hasDoubledCoins ? totalAwarded * 2 : totalAwarded

  const currentIdx = TRACKS.findIndex((t) => t.id === telemetry.trackId)
  const currentTrack = TRACKS[currentIdx] ?? TRACKS[0]
  const nextTrack =
    currentIdx >= 0 && currentIdx + 1 < TRACKS.length ? TRACKS[currentIdx + 1] : null
  const unlockedTrackDef = unlockedNextTrackId
    ? TRACKS.find((t) => t.id === unlockedNextTrackId) ?? null
    : null

  const challengeDelta =
    activeChallenge && activeChallenge.trackId === telemetry.trackId
      ? finalTime - activeChallenge.totalTime
      : null

  const todayReward = getDailyRewardForDay(saveData.dailyStreak)
  const nextDayReward = getNextDailyRewardTeaser(saveData.dailyStreak)
  const chestReady = isDailyChestReady(saveData.dailyMissions)

  const starChecklist: ReadonlyArray<{
    key: TrackStarKey
    title: string
    target: string
    earned: boolean
    isNew: boolean
  }> = [
    {
      key: 'winner',
      title: 'Race Winner',
      target: '1st Place (Race Mode)',
      earned: trackStars.winner,
      isNew: newlyEarnedStars.includes('winner'),
    },
    {
      key: 'driftMaster',
      title: 'Drift Master',
      target: `${currentTrack.driftMasterScore.toLocaleString()} Drift Score`,
      earned: trackStars.driftMaster,
      isNew: newlyEarnedStars.includes('driftMaster'),
    },
    {
      key: 'goldTime',
      title: 'Gold Stopwatch',
      target: `Finish < ${currentTrack.medalTimes.gold}s`,
      earned: trackStars.goldTime,
      isNew: newlyEarnedStars.includes('goldTime'),
    },
  ]

  return (
    <div className="overlay-backdrop" onPointerDown={(e) => e.stopPropagation()}>
      <div className="overlay-card" role="dialog" aria-modal="true">
        <div className="finish-top-eyebrow-row">
          <span className="overlay-eyebrow">
            {telemetry.trackName} · {isEndless ? 'ENDLESS DRIFT' : 'FINISH'}
          </span>
          <span className="stars-summary-badge" aria-label={`Total stars ${totalStars} of ${MAX_TOTAL_STARS}`}>
            ★ {totalStars} / {MAX_TOTAL_STARS}
          </span>
        </div>

        <h1 className="overlay-title">
          {isEndless
            ? 'TIME UP!'
            : telemetry.isAiRaceActive && aiPlacementRank !== null && !activeChallenge
              ? `FINISHED ${formatRankLabel(aiPlacementRank)}`
              : 'RUN COMPLETE'}
        </h1>

        {challengeDelta !== null && activeChallenge && (
          <div
            className={`challenge-result-banner ${challengeDelta <= 0 ? 'challenge-result-banner--win' : 'challenge-result-banner--loss'}`}
          >
            {challengeDelta <= 0
              ? `BEAT ${activeChallenge.racerName} BY ${challengeDelta.toFixed(2)}s!`
              : `${activeChallenge.racerName} WON BY +${challengeDelta.toFixed(2)}s`}
          </div>
        )}

        {unlockedTrackDef && (
          <div className="unlocked-banner unlocked-banner--hero">
            NEW TRACK UNLOCKED: {unlockedTrackDef.name}!
          </div>
        )}

        {isEndless ? (
          <div className="endless-summary-grid">
            <div className="endless-stat-tile">
              <span className="endless-stat-label">CHECKPOINTS</span>
              <strong className="endless-stat-val">{endlessCheckpoints}</strong>
            </div>
            <div className="endless-stat-tile">
              <span className="endless-stat-label">DRIFT SCORE</span>
              <strong className="endless-stat-val">{comboScore.toLocaleString()}</strong>
            </div>
            {isNewBestEndless && (
              <div className="endless-new-best-row">
                <span className="new-best-badge">NEW ENDLESS BEST!</span>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="finish-time-row">
              <div className="finish-time-value">{formatRaceTime(finalTime)}</div>
              {isNewBest && <span className="new-best-badge">NEW BEST!</span>}
            </div>

            <div className={`medal-badge medal-badge--${badge.tierClass}`}>
              {badge.label}
            </div>

            {/* 3 Mastery Stars Checklist */}
            <div className="finish-stars-panel" aria-label="Track mastery stars">
              {starChecklist.map((star) => (
                <div
                  key={star.key}
                  className={`finish-star-item ${star.earned ? 'finish-star-item--lit' : ''} ${star.isNew ? 'finish-star-item--new' : ''}`}
                >
                  <span className="finish-star-glyph" aria-hidden="true">
                    {star.earned ? '★' : '☆'}
                  </span>
                  <div className="finish-star-copy">
                    <span className="finish-star-title">{star.title}</span>
                    <span className="finish-star-target">{star.target}</span>
                  </div>
                  {star.isNew ? (
                    <span className="finish-star-new-tag">+30!</span>
                  ) : (
                    <span className="finish-star-status">
                      {star.earned ? 'DONE' : 'OPEN'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {telemetry.isAiRaceActive && telemetry.raceStandings.length > 0 && (
          <div className="finish-ai-standings" aria-label="Race standings">
            {telemetry.raceStandings.map((entry) => (
              <div
                key={entry.id}
                className={`podium-row finish-ai-row ${entry.isPlayer ? 'podium-row--you' : ''}`}
              >
                <span className="podium-rank">{formatRankLabel(entry.rank)}</span>
                <span
                  className="lobby-color-dot"
                  style={{ backgroundColor: entry.colorHex }}
                />
                <span className="podium-name">
                  {entry.name} {entry.isPlayer ? '(YOU)' : ''}
                </span>
                <span className="podium-time">
                  {entry.finished ? 'FINISHED' : `${Math.round(entry.progress * 100)}%`}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="reward-box">
          {isEndless ? (
            <>
              <div className="reward-row">
                <span>Checkpoints ({endlessCheckpoints} × 10)</span>
                <strong>+{endlessCpCoins}</strong>
              </div>
              <div className="reward-row">
                <span>Drift Combo ({comboScore.toLocaleString()} pts)</span>
                <strong>+{comboCoins}</strong>
              </div>
              {telemetry.coinsCollected > 0 && (
                <div className="reward-row">
                  <span>Track Coins Picked Up</span>
                  <strong>+{telemetry.coinsCollected}</strong>
                </div>
              )}
            </>
          ) : (
            <>
              {aiCoins > 0 && aiPlacementRank !== null && (
                <div className="reward-row">
                  <span>Race Placement ({formatRankLabel(aiPlacementRank)})</span>
                  <strong>+{aiCoins}</strong>
                </div>
              )}
              {(comboScore > 0 || comboCoins > 0) && (
                <div className="reward-row">
                  <span>Drift Combo ({comboScore.toLocaleString()} pts)</span>
                  <strong>+{comboCoins}</strong>
                </div>
              )}
              {starCoins > 0 && (
                <div className="reward-row">
                  <span>New Stars ({newlyEarnedStars.length} × +30)</span>
                  <strong>+{starCoins}</strong>
                </div>
              )}
              <div className="reward-row">
                <span>Track Coins ({telemetry.coinsCollected} / {telemetry.totalCoinsInTrack})</span>
                <strong>+{telemetry.coinsCollected}</strong>
              </div>
              <div className="reward-row">
                <span>{medal === 'NONE' ? 'Finish' : medal} Bonus</span>
                <strong>+{medalBonus}</strong>
              </div>
            </>
          )}
          <div className="reward-row reward-row--total">
            <span>{hasDoubledCoins ? 'Total Earned (2X!)' : 'Total Earned'}</span>
            <strong>+{displayTotal} COINS</strong>
          </div>
        </div>

        {/* One-Click Daily Streak Strip + Tomorrow Teaser */}
        <div className="finish-daily-strip" aria-label="Daily login streak">
          <div className="finish-daily-left">
            <span className="finish-daily-day">
              DAY {saveData.dailyStreak} GIFT · {todayReward.fullLabel}
            </span>
            <span className="finish-daily-tomorrow">
              COME BACK TOMORROW: {nextDayReward.fullLabel}
            </span>
          </div>
          {!saveData.claimedToday ? (
            <button
              type="button"
              className="inline-streak-claim-btn"
              onClick={onClaimDailyStreak}
            >
              CLAIM
            </button>
          ) : (
            <span className="finish-daily-claimed-tag">CLAIMED ✓</span>
          )}
        </div>

        {/* Compact Daily Missions Ticks */}
        <div className="finish-missions-box" aria-label="Daily missions progress">
          {saveData.dailyMissions.missions.map((m) => {
            const canClaim = m.progress >= m.target && !m.claimed
            return (
              <div key={m.id} className="finish-mission-row">
                <span className="finish-mission-label">{m.label}</span>
                {m.claimed ? (
                  <span className="finish-mission-done">CLAIMED</span>
                ) : canClaim ? (
                  <button
                    type="button"
                    className="mission-claim-btn mission-claim-btn--mini"
                    onClick={() => onClaimMission(m.id)}
                  >
                    CLAIM +{m.rewardCoins}!
                  </button>
                ) : (
                  <span className="finish-mission-frac">
                    {Math.min(m.progress, m.target)}/{m.target}
                  </span>
                )}
              </div>
            )
          })}
          {chestReady && !saveData.dailyMissions.chestClaimed && (
            <button
              type="button"
              className="daily-chest-btn daily-chest-btn--ready daily-chest-btn--compact"
              onClick={onClaimChest}
            >
              DAILY BONUS CHEST (+{DAILY_CHEST_BONUS} COINS)
            </button>
          )}
        </div>

        {!activeChallenge && (
          <div className="sp-mode-bar sp-mode-bar--compact" role="group" aria-label="Next run mode">
            <button
              type="button"
              className={`sp-mode-pill ${singlePlayerMode === 'RACE' ? 'sp-mode-pill--active' : ''}`}
              onClick={() => onSelectSinglePlayerMode('RACE')}
            >
              RACE (3 AI)
            </button>
            <button
              type="button"
              className={`sp-mode-pill ${singlePlayerMode === 'ENDLESS' ? 'sp-mode-pill--active' : ''}`}
              onClick={() => onSelectSinglePlayerMode('ENDLESS')}
            >
              ENDLESS
            </button>
            <button
              type="button"
              className={`sp-mode-pill ${singlePlayerMode === 'TIME_TRIAL' ? 'sp-mode-pill--active' : ''}`}
              onClick={() => onSelectSinglePlayerMode('TIME_TRIAL')}
            >
              TIME TRIAL
            </button>
          </div>
        )}

        <div className="finish-actions">
          {canShowRewardedAd &&
            totalAwarded > 0 &&
            onDoubleCoinsRewarded &&
            (hasDoubledCoins ? (
              <div className="reward-ad-applied">2X COINS APPLIED (+{displayTotal})!</div>
            ) : (
              <button
                type="button"
                className="reward-ad-btn"
                disabled={isAdLoading}
                onClick={() => onDoubleCoinsRewarded(totalAwarded)}
              >
                {isAdLoading ? 'LOADING AD...' : `2X COINS (+${totalAwarded}) · AD`}
              </button>
            ))}

          {hasShareableGhost && !hideExternalChallengeShare && !isEndless && (
            <>
              <button
                type="button"
                className="challenge-share-cta"
                onClick={onShareChallenge}
              >
                CHALLENGE FRIEND
              </button>
              {sharedChallengeUrl && (
                <input
                  type="text"
                  readOnly
                  aria-label="Challenge link"
                  className="challenge-url-box"
                  value={sharedChallengeUrl}
                  onFocus={(e) => e.currentTarget.select()}
                />
              )}
            </>
          )}

          {nextTrack &&
            !activeChallenge &&
            !isEndless &&
            saveData.unlockedTrackIds.includes(nextTrack.id) && (
              <button
                type="button"
                className="primary-cta"
                onClick={() => onNextTrack(nextTrack.id)}
              >
                NEXT TRACK: {nextTrack.name}
              </button>
            )}

          <div className="finish-secondary-row finish-secondary-row--three">
            <button
              type="button"
              className={
                nextTrack &&
                !activeChallenge &&
                !isEndless &&
                saveData.unlockedTrackIds.includes(nextTrack.id)
                  ? 'secondary-btn'
                  : 'primary-cta'
              }
              onClick={onRestart}
            >
              {activeChallenge
                ? 'REMATCH (R)'
                : isEndless
                  ? 'PLAY AGAIN (R)'
                  : 'RACE AGAIN (R)'}
            </button>
            <button
              type="button"
              className="secondary-btn secondary-btn--with-badge"
              onClick={onOpenGarage}
            >
              <span>GARAGE</span>
              {hasAffordableUpgradeOrCar && (
                <span className="upgrade-notify-pill">UPGRADE!</span>
              )}
            </button>
            <button type="button" className="secondary-btn" onClick={onMenu}>
              MENU
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
