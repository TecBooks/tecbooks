// Queries for a student's own supplier arrangement (see
// player_part_supplier). The effective price of a BOM row for a player is the
// supplier price they chose, or the Excel price when they have none.

/**
 * The lobby room (Durable Object id = room.game_id) that holds a feasibility
 * game. Rooms link to projects through game_project.
 */
export async function roomIdForProjectGame(database, projectGameId) {
  const row = await database
    .prepare(
      `SELECT gp.game_id AS roomId
       FROM game_project gp
       JOIN feasibility_projects fp ON fp.id = gp.project_id
       WHERE fp.game_id = ?
       ORDER BY gp.game_id DESC
       LIMIT 1`,
    )
    .bind(projectGameId)
    .first();
  return row?.roomId ?? null;
}

/** The game only when this user is a member of its team (a student). */
export async function getGameForMember(database, gameId, userId) {
  return database
    .prepare(
      `SELECT g.id, g.name, g.start_date, g.end_date, g.created_by
       FROM games g
       JOIN game_teams t ON t.game_id = g.id
       JOIN game_team_members m ON m.game_team_id = t.id
       WHERE g.id = ? AND m.user_id = ?`,
    )
    .bind(gameId, userId)
    .first();
}

export async function isTeamMember(database, teamId, userId) {
  const row = await database
    .prepare('SELECT 1 AS ok FROM game_team_members WHERE game_team_id = ? AND user_id = ?')
    .bind(teamId, userId)
    .first();
  return Boolean(row);
}

/** BOM of the team's product (capacity → production line → product). */
export async function getTeamBomId(database, teamId) {
  const row = await database
    .prepare(
      `SELECT pl.product_id AS bomId
       FROM capacity c
       JOIN production_lines pl ON pl.id = c.production_lines
       WHERE c.game_team_id = ?`,
    )
    .bind(teamId)
    .first();
  return row?.bomId ?? null;
}

/**
 * BOM rows with the player's effective price. Owner/teacher reads pass
 * userId = null and get the Excel prices.
 */
export async function listBomPartsForPlayer(database, { bomId, teamId, userId }) {
  if (!bomId) return [];
  const { results } = await database
    .prepare(
      `SELECT rm.id, rm.material_code, rm.material, rm.amount,
              COALESCE(p.unit_cost, rm.price) AS price
       FROM required_materials rm
       LEFT JOIN player_part_supplier p
         ON p.required_material_id = rm.id AND p.game_team_id = ? AND p.user_id IS ?
       WHERE rm.bom_id = ?
       ORDER BY rm.id`,
    )
    .bind(teamId, userId, bomId)
    .all();
  return results ?? [];
}

/** Every row of a BOM with its Excel price (game rooms seed suppliers from it). */
export async function listBomRows(database, bomId) {
  if (!bomId) return [];
  const { results } = await database
    .prepare(
      `SELECT id, material_code, material, amount, price
       FROM required_materials
       WHERE bom_id = ?
       ORDER BY id`,
    )
    .bind(bomId)
    .all();
  return results ?? [];
}

/** One BOM row, only if it belongs to the given BOM. */
export async function getBomRow(database, { requiredMaterialId, bomId }) {
  return database
    .prepare(
      `SELECT id, material_code, material, amount, price
       FROM required_materials
       WHERE id = ? AND bom_id = ?`,
    )
    .bind(requiredMaterialId, bomId)
    .first();
}

export async function getSupplier(database, supplierId) {
  return database
    .prepare('SELECT id, name, country, city, latitude, longitude, price_level AS priceLevel, quality_yield AS qualityYield FROM suppliers WHERE id = ?')
    .bind(supplierId)
    .first();
}

export async function listSuppliers(database) {
  const { results } = await database
    .prepare('SELECT id, name, country, city, latitude, longitude, price_level AS priceLevel, quality_yield AS qualityYield FROM suppliers ORDER BY id')
    .all();
  return results ?? [];
}

/** BOM rows with the player's chosen supplier (null when not chosen yet). */
export async function listPlayerSupplierRows(database, { bomId, teamId, userId }) {
  const { results } = await database
    .prepare(
      `SELECT rm.id AS requiredMaterialId, rm.material_code AS code, rm.material AS description,
              rm.amount AS quantity, rm.price AS excelCost,
              p.supplier_id AS supplierId, p.unit_cost AS unitCost,
              s.name AS supplierName, s.city, s.country, s.latitude, s.longitude
       FROM required_materials rm
       LEFT JOIN player_part_supplier p
         ON p.required_material_id = rm.id AND p.game_team_id = ? AND p.user_id = ?
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE rm.bom_id = ?
       ORDER BY rm.id`,
    )
    .bind(teamId, userId, bomId)
    .all();
  return results ?? [];
}

export async function upsertPlayerSupplier(database, { userId, teamId, requiredMaterialId, supplierId, unitCost }) {
  await database
    .prepare(
      `INSERT INTO player_part_supplier
         (user_id, game_team_id, required_material_id, supplier_id, unit_cost)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id, game_team_id, required_material_id)
       DO UPDATE SET supplier_id = excluded.supplier_id, unit_cost = excluded.unit_cost`,
    )
    .bind(userId, teamId, requiredMaterialId, supplierId, unitCost)
    .run();
}

/** Raw material cost per unit for the player: sum of amount × effective price. */
export async function materialCostPerUnit(database, { bomId, teamId, userId }) {
  const row = await database
    .prepare(
      `SELECT COALESCE(SUM(rm.amount * COALESCE(p.unit_cost, rm.price)), 0) AS total
       FROM required_materials rm
       LEFT JOIN player_part_supplier p
         ON p.required_material_id = rm.id AND p.game_team_id = ? AND p.user_id = ?
       WHERE rm.bom_id = ?`,
    )
    .bind(teamId, userId, bomId)
    .first();
  return Number(row?.total ?? 0);
}
