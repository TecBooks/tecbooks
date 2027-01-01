import { assignRandomSuppliers, supplierUnitCost } from './supplier-assignment.logic.js';
import {
  getBomRow,
  getSupplier,
  getTeamBomId,
  isTeamMember,
  listPlayerSupplierRows,
  listSuppliers,
  materialCostPerUnit,
  upsertPlayerSupplier,
} from '../models/player-supplier.model.js';

function randomInt(n) {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] % n;
}

export async function teamIdForGame(db, gameId) {
  const row = await db
    .prepare('SELECT id FROM game_teams WHERE game_id = ? ORDER BY id LIMIT 1')
    .bind(gameId)
    .first();
  return row?.id ?? null;
}

/** BOM rows of the team's product (capacity → production line → BOM). */
async function bomPartsForTeam(db, teamId) {
  const { results } = await db
    .prepare(
      `SELECT rm.id AS requiredMaterialId, rm.price AS price
       FROM capacity c
       JOIN production_lines pl ON pl.id = c.production_lines
       JOIN required_materials rm ON rm.bom_id = pl.product_id
       WHERE c.game_team_id = ?
       ORDER BY rm.id`,
    )
    .bind(teamId)
    .all();
  return results ?? [];
}

/**
 * The team's initial arrangement, generated once. If two students enter at the
 * same moment, INSERT OR IGNORE keeps the first set and both copy from it.
 */
async function ensureInitialAssignment(db, teamId) {
  const existing = await db
    .prepare('SELECT COUNT(*) AS n FROM game_part_supplier_initial WHERE game_team_id = ?')
    .bind(teamId)
    .first();
  if (Number(existing?.n) > 0) return;

  const parts = await bomPartsForTeam(db, teamId);
  const { results: suppliers } = await db
    .prepare('SELECT id, price_level AS priceLevel FROM suppliers ORDER BY id')
    .all();
  const rows = assignRandomSuppliers(parts, suppliers ?? [], randomInt);
  if (rows.length === 0) return;

  await db.batch(
    rows.map((row) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO game_part_supplier_initial
             (game_team_id, required_material_id, supplier_id, unit_cost)
           VALUES (?, ?, ?, ?)`,
        )
        .bind(teamId, row.requiredMaterialId, row.supplierId, row.unitCost),
    ),
  );
}

/**
 * Puts a student in the game's team and gives them their own copy of the
 * team's initial supplier arrangement (only the first time). Returns the
 * team id, or null when the game has no team.
 */
export async function enrollStudentInGame(db, { gameId, userId }) {
  const teamId = await teamIdForGame(db, gameId);
  if (!teamId) return null;

  await db
    .prepare('INSERT OR IGNORE INTO game_team_members (game_team_id, user_id) VALUES (?, ?)')
    .bind(teamId, userId)
    .run();
  await ensureInitialAssignment(db, teamId);
  await db
    .prepare(
      `INSERT OR IGNORE INTO player_part_supplier
         (user_id, game_team_id, required_material_id, supplier_id, unit_cost)
       SELECT ?, game_team_id, required_material_id, supplier_id, unit_cost
       FROM game_part_supplier_initial
       WHERE game_team_id = ?`,
    )
    .bind(userId, teamId)
    .run();
  return teamId;
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/** Only students on the game's team may read or change their suppliers. */
async function requireTeamPlayer(db, gameId, userId) {
  const teamId = await teamIdForGame(db, gameId);
  if (!teamId) throw httpError(404, 'game_not_found');
  if (!(await isTeamMember(db, teamId, userId))) throw httpError(403, 'not_a_team_player');
  const bomId = await getTeamBomId(db, teamId);
  return { teamId, bomId };
}

/** The player's BOM with their chosen supplier per part, plus the catalog. */
export async function getPlayerSupplierView(db, { gameId, userId }) {
  const { teamId, bomId } = await requireTeamPlayer(db, gameId, userId);
  const rows = await listPlayerSupplierRows(db, { bomId, teamId, userId });
  return {
    parts: rows.map((row) => ({
      requiredMaterialId: row.requiredMaterialId,
      code: row.code,
      description: row.description,
      quantity: Number(row.quantity) || 0,
      excelCost: Number(row.excelCost) || 0,
      supplierId: row.supplierId ?? null,
      supplierName: row.supplierName ?? null,
      city: row.city ?? null,
      country: row.country ?? null,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
      unitCost: row.unitCost ?? null,
    })),
    suppliers: await listSuppliers(db),
    materialCostPerUnit: await materialCostPerUnit(db, { bomId, teamId, userId }),
  };
}

/**
 * The player picks a supplier for one BOM row. The price is the Excel cost of
 * that row x the supplier's price level. Only this player's row changes.
 */
export async function changePlayerSupplier(db, { gameId, userId, requiredMaterialId, supplierId }) {
  const { teamId, bomId } = await requireTeamPlayer(db, gameId, userId);
  const id = Number(supplierId);
  if (!Number.isInteger(id) || id < 1) throw httpError(400, 'invalid_supplier');

  const supplier = await getSupplier(db, id);
  if (!supplier) throw httpError(404, 'supplier_not_found');
  const row = await getBomRow(db, { requiredMaterialId: Number(requiredMaterialId), bomId });
  if (!row) throw httpError(404, 'bom_part_not_found');

  const unitCost = supplierUnitCost(row.price, supplier.priceLevel);
  await upsertPlayerSupplier(db, {
    userId,
    teamId,
    requiredMaterialId: row.id,
    supplierId: supplier.id,
    unitCost,
  });

  return {
    gameId,
    requiredMaterialId: row.id,
    supplierId: supplier.id,
    supplierName: supplier.name,
    unitCost,
    materialCostPerUnit: await materialCostPerUnit(db, { bomId, teamId, userId }),
  };
}
