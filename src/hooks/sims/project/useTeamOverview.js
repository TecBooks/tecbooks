import { useEffect, useMemo, useRef, useState } from 'react'
import useFeasibilityModel from './useFeasibilityModel'
import { applyTeamDecisions } from '@/sims/project-feasibility/game/teamDecisions'
import { overviewMetrics } from '@/sims/project-feasibility/game/overviewMetrics'

/** { [requiredMaterialId]: cost per good unit } from a team_suppliers view. */
export function partCostsFromSuppliers(suppliers) {
  if (!suppliers) return undefined
  return Object.fromEntries(
    suppliers.parts
      .filter((part) => typeof (part.goodUnitCost ?? part.unitCost) === 'number')
      .map((part) => [part.requiredMaterialId, part.goodUnitCost ?? part.unitCost]),
  )
}

/**
 * The team's Overview numbers in MXN (room amounts), recalculated on every
 * decision with the same applyTeamDecisions the dashboard and the round close use.
 * `impact` = { before, after } the last time a team decision (payroll,
 * suppliers) changed the numbers. Teacher premise edits are not team decisions:
 * useGameNotifications reports those.
 */
// riskPremium: the room's (teacher's) value; it moves MARR and NPV, not IRR or
// cash flows, so changing it is not reported as an impact of a team decision.
export default function useTeamOverview({ gameId, premises, employees, suppliers, lines, riskPremium }) {
  const { data: cbm, isPending, isError } = useFeasibilityModel(gameId, 'MXN', 'MXN')
  const partCosts = useMemo(() => partCostsFromSuppliers(suppliers), [suppliers])

  const metrics = useMemo(() => {
    if (!cbm) return null
    const decided = applyTeamDecisions(cbm, { premises: premises?.premises, employees, partCosts, lines }, cbm.currencyRate ?? 1)
    return overviewMetrics(decided, riskPremium ?? undefined)
  }, [cbm, premises, employees, partCosts, lines, riskPremium])

  const [impact, setImpact] = useState(null)
  const previous = useRef(null)
  const previousPremises = useRef(premises)
  // Payroll and suppliers arrive after the model: only changes after both are
  // loaded are decisions (otherwise loading itself would look like an impact).
  const ready = Boolean(employees && suppliers)
  useEffect(() => {
    if (!metrics || !ready) {
      previous.current = null
      return
    }
    const before = previous.current
    previous.current = metrics
    const premisesChanged = previousPremises.current !== premises
    previousPremises.current = premises
    if (premisesChanged) return
    const changed =
      before &&
      (before.irr !== metrics.irr ||
        before.netFlowByYear.some((entry, index) => entry.netFlow !== metrics.netFlowByYear[index]?.netFlow))
    if (changed) setImpact({ before, after: metrics, at: Date.now() })
  }, [metrics, ready, premises])

  return { metrics, impact, isPending: isPending && !cbm, isError }
}
