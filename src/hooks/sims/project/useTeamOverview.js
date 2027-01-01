import { useEffect, useMemo, useRef, useState } from 'react'
import useFeasibilityModel from './useFeasibilityModel'
import { TeamScenario } from '@/sims/project-feasibility/domain/game/TeamScenario'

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
 * decision with the same TeamScenario the dashboard and the round close use.
 * `impact` = { before, after } the last time a team decision (payroll,
 * suppliers, lines; Standard families: the team's input edits) changed the
 * numbers. Teacher edits (premises, Standard PREMISES) are not team
 * decisions: useGameNotifications reports those.
 *
 * rules: the room's GameRules (welcome); kind 'standard' plays roomEdits + teamEdits.
 */
// riskPremium: the room's (teacher's) value; it moves MARR and NPV, not IRR or
// cash flows, so changing it is not reported as an impact of a team decision.
export default function useTeamOverview({ gameId, rules, premises, employees, suppliers, lines, roomEdits, teamEdits, riskPremium }) {
  const { data: cbm, isPending, isError } = useFeasibilityModel(gameId, 'MXN', 'MXN')
  const partCosts = useMemo(() => partCostsFromSuppliers(suppliers), [suppliers])
  const standard = rules?.kind === 'standard'

  const metrics = useMemo(() => {
    if (!cbm) return null
    const decisions = standard
      ? { roomEdits, teamEdits }
      : { premises: premises?.premises, employees, partCosts, lines }
    return new TeamScenario(cbm, decisions, { rate: cbm.currencyRate ?? 1 }).overview(riskPremium ?? undefined)
  }, [cbm, standard, premises, employees, partCosts, lines, roomEdits, teamEdits, riskPremium])

  const [impact, setImpact] = useState(null)
  const previous = useRef(null)
  // Teacher-side inputs: their changes are not this team's decisions.
  const roomInputs = standard ? roomEdits : premises
  const previousPremises = useRef(roomInputs)
  // Payroll and suppliers arrive after the model: only changes after both are
  // loaded are decisions (otherwise loading itself would look like an impact).
  const ready = standard ? Boolean(cbm) : Boolean(employees && suppliers)
  useEffect(() => {
    if (!metrics || !ready) {
      previous.current = null
      return
    }
    const before = previous.current
    previous.current = metrics
    const premisesChanged = previousPremises.current !== roomInputs
    previousPremises.current = roomInputs
    if (premisesChanged) return
    const changed =
      before &&
      (before.irr !== metrics.irr ||
        before.netFlowByYear.some((entry, index) => entry.netFlow !== metrics.netFlowByYear[index]?.netFlow))
    if (changed) setImpact({ before, after: metrics, at: Date.now() })
  }, [metrics, ready, roomInputs])

  return { metrics, impact, isPending: isPending && !cbm, isError }
}
