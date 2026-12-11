import { Hono } from "hono";
import { loggerMiddleware } from "../middleware/logger.middleware";
import { sessionMiddleware } from "../middleware/session.middleware";
import {
  createGame,
  getGameRoom,
  joinGameRoom,
  joinRoom,
} from "../controllers/games.controller";
import { requireTeacher } from "../middleware/require-teacher.middleware";
import { getProjects } from "../controllers/project.controller";
import {
  getRoomModelController,
  getRoomRowsController,
} from "../controllers/game-room-model.controller";

export const gameRoute = new Hono();

gameRoute.use("*", loggerMiddleware);
gameRoute.use("*", sessionMiddleware);

gameRoute.get("/projects", getProjects);
gameRoute.post("/create", requireTeacher, createGame);
gameRoute.get("/rooms/:code", getGameRoom);
gameRoute.post("/rooms/:code/join", joinGameRoom);
// Read-only project data for players (header X-Game-Session = join token).
gameRoute.get("/rooms/:code/model", getRoomModelController);
gameRoute.get("/rooms/:code/rows", getRoomRowsController);
gameRoute.get("/:code/join", joinRoom);
