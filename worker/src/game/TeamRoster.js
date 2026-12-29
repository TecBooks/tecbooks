import {
  assignStudent,
  assertStudentCanChooseTeam,
  autoAssignStudent,
  createTeamState,
  getTeamMembers,
} from "../services/team-assignment.service.js";

/**
 * The room's teams and who is in each (`teamState`): { teams, assignments,
 * studentNames, allowStudentChanges }. Immutable; rules from
 * services/team-assignment.service.js.
 */
export class TeamRoster {
  #state;

  constructor(state) {
    this.#state = state;
  }

  static create(teamCount) {
    return new TeamRoster(createTeamState(teamCount));
  }

  get state() {
    return this.#state;
  }

  get teams() {
    return this.#state?.teams ?? [];
  }

  get assignments() {
    return this.#state?.assignments ?? {};
  }

  get allowStudentChanges() {
    return this.#state?.allowStudentChanges ?? false;
  }

  teamOf(studentId) {
    return this.assignments[studentId] ?? null;
  }

  members() {
    return this.#state ? getTeamMembers(this.#state) : [];
  }

  /** A connecting student: joins the least populated team, keeps a real name. */
  admit({ userId, name }) {
    let state = autoAssignStudent(this.#state, userId);
    const names = state.studentNames ?? {};
    state = {
      ...state,
      studentNames: {
        ...names,
        [userId]: name && name !== "Player" ? name : names[userId] || name || "Student",
      },
    };
    return new TeamRoster(state);
  }

  /** The teacher moves a connected student (lobby only - checked by the session). */
  assign(studentId, teamId) {
    if (!Object.prototype.hasOwnProperty.call(this.assignments, studentId)) {
      throw new Error("Student is not connected to this game");
    }
    return new TeamRoster(assignStudent(this.#state, studentId, teamId));
  }

  /** A student picks a team, if the teacher allows it and the game has not started. */
  choose(studentId, teamId, status) {
    assertStudentCanChooseTeam(this.#state, status);
    return new TeamRoster(assignStudent(this.#state, studentId, teamId));
  }

  setTeamChanges(allowed) {
    if (typeof allowed !== "boolean") throw new Error("Team change setting must be a boolean");
    return new TeamRoster({ ...this.#state, allowStudentChanges: allowed });
  }

  /** What every `presence` message says about the teams. */
  toPresence() {
    return {
      teams: this.teams,
      teamMembers: this.members(),
      teamAssignments: this.assignments,
      allowTeamChanges: this.allowStudentChanges,
    };
  }
}
