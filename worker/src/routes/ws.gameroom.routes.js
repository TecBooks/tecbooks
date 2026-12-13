import {
  assignStudentToTeam,
  chooseStudentTeam,
  createTeamEmployee,
  deleteTeamEmployee,
  getTeamEmployees,
  updateTeamEmployee,
  setStudentTeamChanges,
  startGame,
  studentAction,
  updatePremise,
  buyProductionLine,
  updateProductionLine,
  getTeamSuppliers,
  changeTeamSupplierChoice,
  pauseGameRound,
  resumeGameRound,
  endRoundNow,
  scheduleGameEndAction,
  markTeamReady,
  setRiskPremium,
} from "../controllers/ws.game.controller";
import { requireAuth, requireTeacher } from "../middleware/ws.middlewares";
import { createWsRouter } from "../utils/ws-router";

export const router = createWsRouter();

router.on("start_game", requireTeacher, startGame);
router.on("assign_student", requireTeacher, assignStudentToTeam);
router.on("set_team_changes", requireTeacher, setStudentTeamChanges);
router.on("choose_team", requireAuth, chooseStudentTeam);
router.on("action", requireTeacher, studentAction);
router.on("update_premise", requireTeacher, updatePremise);
router.on("employees_get", requireAuth, getTeamEmployees);
router.on("employee_create", requireAuth, createTeamEmployee);
router.on("employee_update", requireAuth, updateTeamEmployee);
router.on("employee_delete", requireAuth, deleteTeamEmployee);
router.on("suppliers_get", requireAuth, getTeamSuppliers);
router.on("supplier_change", requireAuth, changeTeamSupplierChoice);
router.on("buy_production_line", requireAuth, buyProductionLine);
router.on("update_production_line", requireAuth, updateProductionLine);
router.on("pause_round", requireTeacher, pauseGameRound);
router.on("resume_round", requireTeacher, resumeGameRound);
router.on("end_round", requireTeacher, endRoundNow);
router.on("schedule_game_end", requireTeacher, scheduleGameEndAction);
router.on("team_ready", requireAuth, markTeamReady);
router.on("set_risk_premium", requireTeacher, setRiskPremium);
