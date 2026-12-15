import { useCallback, useEffect, useRef, useState } from 'react'
import {
  diffPremises,
  gameEndNotification,
  premisesNotification,
  riskPremiumNotification,
  roundClosedNotification,
} from '@/sims/project-feasibility/game/gameNotifications'

// The teacher edits premises cell by cell: edits this close together are one notice.
const PREMISES_BATCH_MS = 1500

/**
 * Real-time notices for a student's team (shown one at a time, see
 * GameNotificationDialog). Watches what the room sends - premises, risk
 * premium, closed rounds, scheduled game end - and queues only what changes
 * the team's numbers (rules in game/gameNotifications.js). Nothing is queued
 * until the team's numbers are loaded (`ready`), so joining doesn't notify.
 */
export default function useGameNotifications({ ready, metrics, premises, riskPremium, roundResults, teamId, yearIndex, gameEndsAt, gameEndPausedRemainingMs }) {
  const [queue, setQueue] = useState([])
  const nextId = useRef(0)
  const push = useCallback((notice) => {
    if (!notice) return
    nextId.current += 1
    setQueue((current) => [...current, { ...notice, id: nextId.current }])
  }, [])
  const dismiss = useCallback(() => setQueue((current) => current.slice(1)), [])

  const lastMetrics = useRef(null)
  const latestMetrics = useRef(null)
  const yearIndexRef = useRef(yearIndex)
  yearIndexRef.current = yearIndex

  // Premises: merge the teacher's edits, then judge them all at once.
  const previousPremises = useRef(null)
  const pending = useRef(null)
  useEffect(() => {
    const previous = previousPremises.current
    previousPremises.current = premises
    if (!ready || !previous || previous === premises) return
    const changes = diffPremises(previous.premises, premises?.premises)
    if (changes.length === 0) return
    if (!pending.current) pending.current = { changes: [], before: lastMetrics.current, timer: null }
    pending.current.changes.push(...changes)
    clearTimeout(pending.current.timer)
    pending.current.timer = setTimeout(() => {
      const batch = pending.current
      pending.current = null
      // The next batch compares with the numbers after this one.
      lastMetrics.current = latestMetrics.current
      const notice = premisesNotification({
        changes: batch.changes,
        years: premises?.years,
        yearIndex: yearIndexRef.current,
        before: batch.before,
        after: latestMetrics.current,
      })
      push(notice)
    }, PREMISES_BATCH_MS)
  }, [premises, ready, push])
  useEffect(() => () => clearTimeout(pending.current?.timer), [])

  // Risk premium: MARR / NPV before and after.
  const previousRisk = useRef(riskPremium)
  useEffect(() => {
    const from = previousRisk.current
    previousRisk.current = riskPremium
    if (!ready || from == null || from === riskPremium) return
    push(riskPremiumNotification({ from, to: riskPremium, before: lastMetrics.current, after: metrics }))
  }, [riskPremium, ready, metrics, push])

  // Keep the metrics the next change is compared with (after the effects above).
  useEffect(() => {
    latestMetrics.current = metrics
    if (!pending.current) lastMetrics.current = metrics
  }, [metrics])

  // A year closed for this team.
  const seenResults = useRef(null)
  useEffect(() => {
    const mine = (roundResults ?? []).map((entry) => entry.results?.[teamId]).filter(Boolean)
    if (!ready || seenResults.current === null) {
      seenResults.current = mine.length
      return
    }
    if (mine.length > seenResults.current) {
      const result = mine.at(-1)
      const nextYear = metrics?.netFlowByYear?.find((entry) => entry.year > result.year)?.year
      push(roundClosedNotification({ result, nextYear }))
    }
    seenResults.current = mine.length
  }, [roundResults, teamId, ready, metrics, push])

  // The teacher scheduled or cancelled the end of the game. While paused the
  // end is kept as remaining ms (gameEndsAt is null), which is not a cancel.
  const secondsToEnd = gameEndsAt ? (gameEndsAt - Date.now()) / 1000 : gameEndPausedRemainingMs != null ? gameEndPausedRemainingMs / 1000 : null
  const scheduled = secondsToEnd !== null
  const secondsRef = useRef(secondsToEnd)
  secondsRef.current = secondsToEnd
  const wasScheduled = useRef(scheduled)
  useEffect(() => {
    const from = wasScheduled.current
    wasScheduled.current = scheduled
    if (!ready || from === scheduled) return
    push(scheduled ? gameEndNotification({ secondsLeft: secondsRef.current }) : gameEndNotification({ cancelled: true }))
  }, [scheduled, ready, push])

  return { notice: queue[0] ?? null, pendingCount: Math.max(queue.length - 1, 0), dismiss }
}
