-- Standard templates are not Novus workbooks. The dashboard reads this
-- document from GET /api/feasibility/:gameId. The program catalog does not.

CREATE TABLE "standard_models" (
  "game_id" INTEGER PRIMARY KEY,
  "document" TEXT NOT NULL,
  FOREIGN KEY ("game_id") REFERENCES "games"("id")
);
