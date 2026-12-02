CREATE TABLE "sessions" (
  "token_hash" TEXT PRIMARY KEY,
  "user_id" INTEGER NOT NULL,
  "expires_at" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "idx_sessions_user_id" ON "sessions" ("user_id");
CREATE INDEX "idx_sessions_expires_at" ON "sessions" ("expires_at");

ALTER TABLE "users" DROP COLUMN "clerk_user_id";
