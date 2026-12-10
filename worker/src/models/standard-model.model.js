export async function insertStandardModel(database, gameId, document) {
  await database
    .prepare('INSERT INTO standard_models (game_id, document) VALUES (?, ?)')
    .bind(gameId, JSON.stringify(document))
    .run();
}

export async function getStandardModel(database, gameId) {
  const row = await database
    .prepare('SELECT document FROM standard_models WHERE game_id = ?')
    .bind(gameId)
    .first();
  if (!row?.document) return null;
  return JSON.parse(row.document);
}
