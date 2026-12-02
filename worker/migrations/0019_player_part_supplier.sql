-- Supplier assignment per game and per player.
--
-- game_part_supplier_initial: the arrangement generated ONCE per game (team),
-- the first time a student enters. Every student starts from a copy of it.
--
-- player_part_supplier: each player's own arrangement, keyed by player (user),
-- team and BOM row (required_materials.id). Changing a supplier only touches
-- this table; the Excel values in required_materials never change.

CREATE TABLE IF NOT EXISTS game_part_supplier_initial (
  game_team_id INTEGER NOT NULL,
  required_material_id INTEGER NOT NULL,
  supplier_id INTEGER NOT NULL,
  unit_cost REAL NOT NULL CHECK (unit_cost > 0),
  PRIMARY KEY (game_team_id, required_material_id),
  FOREIGN KEY (game_team_id) REFERENCES game_teams(id),
  FOREIGN KEY (required_material_id) REFERENCES required_materials(id),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);

CREATE TABLE IF NOT EXISTS player_part_supplier (
  user_id INTEGER NOT NULL,
  game_team_id INTEGER NOT NULL,
  required_material_id INTEGER NOT NULL,
  supplier_id INTEGER NOT NULL,
  unit_cost REAL NOT NULL CHECK (unit_cost > 0),
  PRIMARY KEY (user_id, game_team_id, required_material_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (game_team_id) REFERENCES game_teams(id),
  FOREIGN KEY (required_material_id) REFERENCES required_materials(id),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);
