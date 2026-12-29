export async function getPremises(db, gameId) {
  return await db
    .prepare("SELECT * FROM premises WHERE game_id = ?")
    .bind(gameId)
    .first();
}

export async function updatePremiseScalar(db, gameId, column, value) {
  await db.prepare(`UPDATE premises SET ${column} = ? WHERE game_id = ?`).bind(value, gameId).run();
}

export async function upsertPremiseYear(db, gameId, year, column, value, table) {
  const target = table === 'percentage' ? 'premises_percentage_yearly' : 'premises_yearly';
  await db.prepare(
    `INSERT INTO ${target} (game_id, year, ${column}) VALUES (?, ?, ?)
     ON CONFLICT(game_id, year) DO UPDATE SET ${column} = excluded.${column}`,
  ).bind(gameId, year, value).run();
}

export async function updatePremisePercentage(db, gameId, column, value) {
  await db.prepare(`UPDATE premises_percentage SET ${column} = ? WHERE game_id = ?`).bind(value, gameId).run();
}

export async function updateDepreciationYear(db, deprecationId, year, value) {
  const result = await db.prepare(
    'UPDATE premises_deprecations_yearly SET rate = ? WHERE deprecation_id = ? AND year = ?',
  ).bind(value, deprecationId, year).run();
  if (result.meta.changes === 0) {
    await db.prepare(
      'INSERT INTO premises_deprecations_yearly (deprecation_id, year, rate) VALUES (?, ?, ?)',
    ).bind(deprecationId, year, value).run();
  }
}
