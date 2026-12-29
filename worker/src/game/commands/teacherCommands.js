import { TeacherCommand } from "./GameCommand.js";

// Commands of the room's teacher (lobby setup, round controls, room settings).

export class StartGame extends TeacherCommand {
  static type = "start_game";
  static execute({ session, user }) {
    return session.start(user);
  }
}

export class AssignStudent extends TeacherCommand {
  static type = "assign_student";
  static execute({ session, payload }) {
    return session.assignStudent(payload?.studentId, payload?.teamId);
  }
}

export class SetTeamChanges extends TeacherCommand {
  static type = "set_team_changes";
  static execute({ session, payload }) {
    return session.setTeamChanges(payload?.enabled);
  }
}

/** Relays an action to everyone (kept from before the refactor). */
export class StudentAction extends TeacherCommand {
  static type = "action";
  static execute({ session, user, payload }) {
    return session.studentAction(user, payload);
  }
}

export class UpdatePremise extends TeacherCommand {
  static type = "update_premise";
  static execute({ session, payload }) {
    return session.updatePremise(payload ?? {});
  }
}

export class PauseRound extends TeacherCommand {
  static type = "pause_round";
  static execute({ session }) {
    return session.pause();
  }
}

export class ResumeRound extends TeacherCommand {
  static type = "resume_round";
  static execute({ session }) {
    return session.resume();
  }
}

export class EndRoundNow extends TeacherCommand {
  static type = "end_round";
  static execute({ session }) {
    return session.endRoundNow();
  }
}

export class ScheduleGameEnd extends TeacherCommand {
  static type = "schedule_game_end";
  static execute({ session, payload }) {
    return session.scheduleGameEnd(payload?.minutes);
  }
}

export class SetRiskPremium extends TeacherCommand {
  static type = "set_risk_premium";
  static execute({ session, payload }) {
    return session.setRiskPremium(payload?.value);
  }
}

export const TEACHER_COMMANDS = [
  StartGame,
  AssignStudent,
  SetTeamChanges,
  StudentAction,
  UpdatePremise,
  PauseRound,
  ResumeRound,
  EndRoundNow,
  ScheduleGameEnd,
  SetRiskPremium,
];
