// Real-time notices for a game team. Only news that changes the team's own
// numbers becomes a notice; everything else is noise and is dropped.
import { isRatePremise, premiseText } from "@/components/sims/program/game/premiseValues";
import { formatMXN } from "./formatMXN";
import { NOTIFICATION_MAX_LINES, NOTIFICATION_MIN_EFFECT } from "../../../utils/constants/game.js";


const PREMISE_LABELS = {
  startingMoney: "Starting money",
  demandGrowth: "Annual demand growth",
  fxClose: "Exchange rate (USD)",
  nationalLeadingRate: "Domestic benchmark rate",
  cpp: "CPP (average cost of funds)",
  cetes: "CETES",
  libor: "LIBOR",
  nationalInflation: "Domestic inflation",
  foreignInflation: "Foreign inflation",
  isr: "Income tax (ISR)",
  impac: "Asset tax (IMPAC)",
  ptu: "Profit sharing (PTU)",
  inventoryPct: "Inventory",
  suppliersPct: "Accounts payable",
  shortTermLiabilityPct: "Short-term liabilities",
  directProductCostPct: "Direct product cost",
  indirectProductCostPct: "Indirect product cost",
  salesExpensePct: "Selling expenses",
  adminPct: "Administrative expenses",
  depreciationBuildings: "Depreciation - buildings",
  depreciationTransport: "Depreciation - transport",
  depreciationCompute: "Depreciation - computers",
  depreciationMachinery: "Depreciation - machinery",
};

const labelOf = (path) =>
  PREMISE_LABELS[path[0]] ??
  (path[0] === "depreciationByCategory" ? `Depreciation - ${path[1]}` : path.at(-1).replace(/([A-Z])/g, " $1").toLowerCase());

const valueText = (path, value) => {
  const text = premiseText(path, value);
  return text === "" ? "—" : isRatePremise(path) ? `${text}%` : text;
};

const pct = (value) => (Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "n/a");
const signed = (amount) => `${amount >= 0 ? "+" : "−"}${formatMXN(Math.abs(amount))}`;

function walk(value, path, out) {
  if (Array.isArray(value)) out.push([path, value]);
  else if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) walk(item, [...path, key], out);
  else out.push([path, value]);
  return out;
}

/** [{ path, index, from, to }] that differ between two premises objects. */
export function diffPremises(previous, next) {
  if (!previous || !next) return [];
  const before = new Map(walk(previous, [], []).map(([path, value]) => [path.join("."), value]));
  const changes = [];
  for (const [path, value] of walk(next, [], [])) {
    const old = before.get(path.join("."));
    if (Array.isArray(value)) {
      value.forEach((to, index) => {
        const from = Array.isArray(old) ? old[index] : undefined;
        if (from !== to) changes.push({ path, index, from, to });
      });
    } else if (old !== value) {
      changes.push({ path, index: null, from: old, to: value });
    }
  }
  return changes;
}

/** What the premise changes did to the team: this year's flow, NPV, IRR. */
function effectOf(before, after, yearIndex) {
  if (!before || !after) return null;
  const flowBefore = before.netFlowByYear?.[yearIndex];
  const flowAfter = after.netFlowByYear?.[yearIndex];
  const flowDelta = flowBefore && flowAfter ? flowAfter.netFlow - flowBefore.netFlow : 0;
  const npvDelta = Number.isFinite(before.npv) && Number.isFinite(after.npv) ? after.npv - before.npv : 0;
  return { flowDelta, npvDelta, year: flowAfter?.year, irrBefore: before.irr, irrAfter: after.irr };
}

/**
 * The teacher changed premises (changes merged over a short window). null when
 * it is not worth interrupting: only closed years touched, or no effect on the
 * team's numbers.
 */
export function premisesNotification({ changes, years, yearIndex, before, after }) {
  const open = (changes ?? []).filter(
    (change) => change.from !== change.to && (change.index === null || change.index >= yearIndex),
  );
  if (open.length === 0) return null;
  const effect = effectOf(before, after, yearIndex);
  if (!effect || (Math.abs(effect.flowDelta) < NOTIFICATION_MIN_EFFECT && Math.abs(effect.npvDelta) < NOTIFICATION_MIN_EFFECT)) return null;

  const lines = open.slice(0, NOTIFICATION_MAX_LINES).map(({ path, index, from, to }) => {
    const year = index === null ? "" : ` ${years?.[index] ?? ""}`;
    return `${labelOf(path)}${year}: ${valueText(path, from)} → ${valueText(path, to)}`;
  });
  if (open.length > NOTIFICATION_MAX_LINES) lines.push(`…and ${open.length - NOTIFICATION_MAX_LINES} more`);

  const effects = [];
  if (Math.abs(effect.flowDelta) >= NOTIFICATION_MIN_EFFECT && effect.year) effects.push(`Net cash flow ${effect.year}: ${signed(effect.flowDelta)}`);
  if (Math.abs(effect.npvDelta) >= NOTIFICATION_MIN_EFFECT) effects.push(`NPV: ${signed(effect.npvDelta)}`);
  if (effect.irrBefore !== effect.irrAfter) effects.push(`IRR: ${pct(effect.irrBefore)} → ${pct(effect.irrAfter)}`);

  const worse = effect.flowDelta !== 0 ? effect.flowDelta < 0 : effect.npvDelta < 0;
  return {
    kind: "premises",
    severity: worse ? "warning" : "success",
    title: open.length === 1 ? "The teacher changed a premise" : `The teacher changed ${open.length} premises`,
    lines,
    effects,
  };
}

/** The risk premium changed: MARR and NPV move, cash flows don't. */
export function riskPremiumNotification({ from, to, before, after }) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
  const effects = [];
  if (before && after) {
    effects.push(`MARR: ${pct(before.marr)} → ${pct(after.marr)}`);
    if (Number.isFinite(before.npv) && Number.isFinite(after.npv)) effects.push(`NPV: ${signed(after.npv - before.npv)}`);
  }
  return {
    kind: "risk_premium",
    severity: to > from ? "warning" : "success",
    title: "The teacher changed the risk premium",
    lines: [`Risk premium: ${pct(from)} → ${pct(to)}`, "Your project now has to beat a different MARR."],
    effects,
  };
}

/** A round closed = one project year was added to the team's balance. */
export function roundClosedNotification({ result, nextYear }) {
  if (!result || !Number.isFinite(result.netFlow)) return null;
  return {
    kind: "round_closed",
    severity: result.netFlow >= 0 ? "success" : "error",
    title: `Year ${result.year} closed: you ${result.netFlow >= 0 ? "made" : "lost"} money`,
    // { label, value, amount }: the value is green when amount > 0, red when < 0.
    lines: [
      { label: "Your net cash flow", value: signed(result.netFlow), amount: result.netFlow },
      { label: "Team balance", value: formatMXN(result.balance), amount: result.balance },
      ...(nextYear ? [`Now playing ${nextYear}.`] : []),
    ],
    effects: [],
  };
}

/** The teacher scheduled (or cancelled) the end of the game. */
export function gameEndNotification({ secondsLeft, cancelled = false }) {
  if (cancelled) {
    return { kind: "game_end", severity: "info", title: "Game end cancelled", lines: ["The game continues normally."], effects: [] };
  }
  if (!Number.isFinite(secondsLeft)) return null;
  const minutes = Math.max(1, Math.round(secondsLeft / 60));
  return {
    kind: "game_end",
    severity: "warning",
    title: "The game is about to end",
    lines: [`The teacher will end the game in about ${minutes} minute${minutes === 1 ? "" : "s"}.`, "The highest balance wins."],
    effects: [],
  };
}
