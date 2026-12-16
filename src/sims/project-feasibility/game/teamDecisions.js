import { applyDerivedBase } from "../model/applyDerivedBase.js";
import { computeCashBalanceByYear } from "../costTable/cashFlowCalculations.js";
import { cbmToCostTableInputs } from "../costTable/cbmToCostTableInputs.js";
import { applyTeamProduction } from "./productionLines.js";

/**
 * A game team's decisions applied on the room project's model. Shared by the
 * student/teacher dashboard (instant recalculation) and the worker's year
 * close (worker/src/services/round-close.service.js), so both compute the
 * same numbers with the same methodology.
 *
 * decisions (room amounts are MXN):
 * - premises:  the teacher's live premises (CBM premises shape), replaces cbm.premises
 * - employees: the team's payroll (CBM employee shape)
 * - partCosts: { [requiredMaterialId]: unit cost } from the team's suppliers
 * - lines:     the team's production lines (productionState); quality and
 *              units sold follow staffing, shift length and capacity
 *              (see productionLines.js)
 *
 * `rate` converts those MXN amounts into the currency `cbm` is already in
 * (1 = MXN). Returns a new derived model; `cbm` is not mutated.
 */
export function applyTeamDecisions(cbm, { premises, employees, partCosts, lines } = {}, rate = 1) {
  const money = (value) => (typeof value === "number" ? value * rate : value);
  // applyDerivedBase rewrites capacity.line and derivedBase: copy what it touches.
  const next = { ...cbm, capacity: { ...cbm.capacity } };

  if (premises) {
    next.premises = { ...premises, startingMoney: money(premises.startingMoney) };
  }
  if (employees) {
    next.employees = employees.map((employee) => ({
      ...employee,
      percepcion: money(employee.percepcion),
    }));
  }
  if (partCosts) {
    next.bom = {
      ...cbm.bom,
      parts: (cbm.bom?.parts ?? []).map((part) => {
        const cost = partCosts[part.requiredMaterialId];
        return typeof cost === "number" && Number.isFinite(cost)
          ? { ...part, cost: money(cost) }
          : part;
      }),
    };
  }
  if (lines) {
    const { purchaseOrders } = cbmToCostTableInputs(next).production;
    applyTeamProduction(next, cbm, lines, purchaseOrders);
  }
  return applyDerivedBase(next);
}

/**
 * One year of the cash flow (Cash Flows tab, base values): what that year adds
 * to the cash balance = ending balance - beginning balance. A game round
 * closes one year with this. null when the year is outside the horizon.
 */
export function yearNetCashFlow(cbm, yearIndex) {
  const { saldoInicialByYear, endingBalanceByYear, years } = computeCashBalanceByYear(cbm);
  const year = years[yearIndex];
  if (year === undefined) return null;
  const netFlow = endingBalanceByYear[year] - saldoInicialByYear[year];
  return Number.isFinite(netFlow) ? { year, netFlow } : null;
}
