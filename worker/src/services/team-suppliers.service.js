// Supplier per BOM part for each team of a game room. Like the team payroll,
// it lives in the GameRoom Durable Object (`teamSuppliers`), never in D1: the
// uploaded project keeps its Excel prices. Price rule and random start come
// from supplier-assignment.logic.js (same as the per-player D1 version).
//
// Every team starts with the "project supplier": the uploaded Excel cost at
// 100% quality, so a game starts exactly on the project's own numbers (the
// calculator's IRR / NPV). Catalog suppliers are what a team can switch to.
import { goodUnitCost, supplierUnitCost } from "./supplier-assignment.logic.js";
import { getGameTeamId } from "../models/feasibility-read.model.js";
import { getTeamBomId, listBomRows, listSuppliers } from "../models/player-supplier.model.js";

const toNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export const PROJECT_SUPPLIER_ID = 0;
// Located at the plant (SupplierMapDialog PLANT): it is the project's own sourcing.
export const PROJECT_SUPPLIER = Object.freeze({
  id: PROJECT_SUPPLIER_ID,
  name: "Project supplier",
  country: "Mexico",
  city: "Monterrey",
  latitude: 25.6866,
  longitude: -100.3161,
  priceLevel: 1,
  qualityYield: 1,
  isProjectSupplier: true,
});

/** Setup with the project supplier first (rooms stored before it existed lack it). */
export function withProjectSupplier(setup) {
  if (!setup || setup.suppliers?.some((supplier) => supplier.id === PROJECT_SUPPLIER_ID)) return setup;
  return { ...setup, suppliers: [{ ...PROJECT_SUPPLIER }, ...(setup.suppliers ?? [])] };
}

/** The room project's BOM parts and the supplier catalog (read once from D1). */
export async function loadSupplierSetup(database, projectGameId) {
  const teamId = await getGameTeamId(database, projectGameId);
  const bomId = teamId ? await getTeamBomId(database, teamId) : null;
  const [rows, suppliers] = await Promise.all([listBomRows(database, bomId), listSuppliers(database)]);
  return withProjectSupplier({
    parts: rows.map((row) => ({
      requiredMaterialId: row.id,
      code: row.material_code,
      description: row.material,
      quantity: toNumber(row.amount),
      excelCost: toNumber(row.price),
    })),
    suppliers: suppliers.map((supplier) => ({
      ...supplier,
      priceLevel: toNumber(supplier.priceLevel),
      qualityYield: toNumber(supplier.qualityYield) || 1,
    })),
  });
}

/**
 * { [teamId]: { [requiredMaterialId]: { supplierId, unitCost, qualityYield } } } -
 * every part starts with the project supplier (Excel cost, 100% quality).
 * unitCost is the price; the model pays goodUnitCost (price / quality yield).
 */
export function seedTeamSuppliers(teams, setup) {
  return Object.fromEntries(
    (teams ?? []).map((team) => [
      team.id,
      Object.fromEntries(
        setup.parts.map((part) => [
          part.requiredMaterialId,
          {
            supplierId: PROJECT_SUPPLIER_ID,
            unitCost: supplierUnitCost(part.excelCost, PROJECT_SUPPLIER.priceLevel),
            qualityYield: PROJECT_SUPPLIER.qualityYield,
          },
        ]),
      ),
    ]),
  );
}

/** A team picks a supplier for one part; returns the team's new assignment. */
export function changeTeamSupplier(assignment, setup, requiredMaterialId, supplierId) {
  const part = setup.parts.find((candidate) => candidate.requiredMaterialId === Number(requiredMaterialId));
  if (!part) throw new Error("This part is not in the project's BOM");
  const validId = supplierId !== null && supplierId !== undefined && supplierId !== "" && Number.isInteger(Number(supplierId));
  const supplier = validId ? withProjectSupplier(setup).suppliers.find((candidate) => candidate.id === Number(supplierId)) : null;
  if (!supplier) throw new Error("Choose a supplier from the list");
  return {
    ...assignment,
    [part.requiredMaterialId]: {
      supplierId: supplier.id,
      unitCost: supplierUnitCost(part.excelCost, supplier.priceLevel),
      qualityYield: supplier.qualityYield ?? 1,
    },
  };
}

/** { [requiredMaterialId]: cost per good unit } - what the financial model needs. */
export function partCostsFor(assignment) {
  return Object.fromEntries(
    Object.entries(assignment ?? {}).map(([id, choice]) => [id, goodUnitCost(choice.unitCost, choice.qualityYield)]),
  );
}

/** What the BOM list and the map show for one team. */
export function teamSupplierView(rawSetup, assignment) {
  const setup = withProjectSupplier(rawSetup);
  const byId = new Map(setup.suppliers.map((supplier) => [supplier.id, supplier]));
  const parts = setup.parts.map((part) => {
    const choice = assignment?.[part.requiredMaterialId];
    const supplier = choice ? byId.get(choice.supplierId) : null;
    return {
      ...part,
      supplierId: supplier?.id ?? null,
      supplierName: supplier?.name ?? null,
      city: supplier?.city ?? null,
      country: supplier?.country ?? null,
      latitude: supplier?.latitude ?? null,
      longitude: supplier?.longitude ?? null,
      unitCost: choice?.unitCost ?? null,
      qualityYield: choice ? choice.qualityYield ?? 1 : null,
      goodUnitCost: choice ? goodUnitCost(choice.unitCost, choice.qualityYield) : null,
    };
  });
  return {
    parts,
    suppliers: setup.suppliers,
    materialCostPerUnit: parts.reduce(
      (total, part) => total + part.quantity * (part.goodUnitCost ?? part.excelCost),
      0,
    ),
  };
}
