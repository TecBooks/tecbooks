// Supplier per BOM part for each team of a game room. Like the team payroll,
// it lives in the GameRoom Durable Object (`teamSuppliers`), never in D1: the
// uploaded project keeps its Excel prices. Price rule and random start come
// from supplier-assignment.logic.js (same as the per-player D1 version).
import { assignRandomSuppliers, supplierUnitCost } from "./supplier-assignment.logic.js";
import { getGameTeamId } from "../models/feasibility-read.model.js";
import { getTeamBomId, listBomRows, listSuppliers } from "../models/player-supplier.model.js";

const toNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** The room project's BOM parts and the supplier catalog (read once from D1). */
export async function loadSupplierSetup(database, projectGameId) {
  const teamId = await getGameTeamId(database, projectGameId);
  const bomId = teamId ? await getTeamBomId(database, teamId) : null;
  const [rows, suppliers] = await Promise.all([listBomRows(database, bomId), listSuppliers(database)]);
  return {
    parts: rows.map((row) => ({
      requiredMaterialId: row.id,
      code: row.material_code,
      description: row.material,
      quantity: toNumber(row.amount),
      excelCost: toNumber(row.price),
    })),
    suppliers: suppliers.map((supplier) => ({ ...supplier, priceLevel: toNumber(supplier.priceLevel) })),
  };
}

/** { [teamId]: { [requiredMaterialId]: { supplierId, unitCost } } } - a random supplier per part. */
export function seedTeamSuppliers(teams, setup, randomInt) {
  const parts = setup.parts.map((part) => ({ requiredMaterialId: part.requiredMaterialId, price: part.excelCost }));
  return Object.fromEntries(
    (teams ?? []).map((team) => [
      team.id,
      Object.fromEntries(
        assignRandomSuppliers(parts, setup.suppliers, randomInt).map((row) => [
          row.requiredMaterialId,
          { supplierId: row.supplierId, unitCost: row.unitCost },
        ]),
      ),
    ]),
  );
}

/** A team picks a supplier for one part; returns the team's new assignment. */
export function changeTeamSupplier(assignment, setup, requiredMaterialId, supplierId) {
  const part = setup.parts.find((candidate) => candidate.requiredMaterialId === Number(requiredMaterialId));
  if (!part) throw new Error("This part is not in the project's BOM");
  const supplier = setup.suppliers.find((candidate) => candidate.id === Number(supplierId));
  if (!supplier) throw new Error("Choose a supplier from the list");
  return {
    ...assignment,
    [part.requiredMaterialId]: {
      supplierId: supplier.id,
      unitCost: supplierUnitCost(part.excelCost, supplier.priceLevel),
    },
  };
}

/** { [requiredMaterialId]: unitCost } - what the financial model needs. */
export function partCostsFor(assignment) {
  return Object.fromEntries(
    Object.entries(assignment ?? {}).map(([id, choice]) => [id, choice.unitCost]),
  );
}

/** What the BOM list and the map show for one team. */
export function teamSupplierView(setup, assignment) {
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
    };
  });
  return {
    parts,
    suppliers: setup.suppliers,
    materialCostPerUnit: parts.reduce(
      (total, part) => total + part.quantity * (part.unitCost ?? part.excelCost),
      0,
    ),
  };
}
