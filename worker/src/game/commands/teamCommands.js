import { TeamCommand } from "./GameCommand.js";

// Commands of a team (a student; the teacher may read any team's state).
// Payroll, suppliers and lines: Novus families. Input edits: Standard families.

export class ChooseTeam extends TeamCommand {
  static type = "choose_team";
  static execute({ session, user, payload }) {
    return session.chooseTeam(user, payload?.teamId);
  }
}

export class MarkTeamReady extends TeamCommand {
  static type = "team_ready";
  static execute({ session, user, payload }) {
    return session.markTeamReady(user, payload?.ready);
  }
}

export class GetEmployees extends TeamCommand {
  static type = "employees_get";
  static async execute({ session, user, payload, reply }) {
    reply(await session.getEmployees(user, payload?.teamId));
  }
}

export class CreateEmployee extends TeamCommand {
  static type = "employee_create";
  static execute({ session, user, payload }) {
    return session.createEmployee(user, payload?.employee);
  }
}

export class UpdateEmployee extends TeamCommand {
  static type = "employee_update";
  static execute({ session, user, payload }) {
    return session.updateEmployee(user, payload?.id, payload?.employee);
  }
}

export class DeleteEmployee extends TeamCommand {
  static type = "employee_delete";
  static execute({ session, user, payload }) {
    return session.deleteEmployee(user, payload?.id);
  }
}

export class GetSuppliers extends TeamCommand {
  static type = "suppliers_get";
  static async execute({ session, user, payload, reply }) {
    reply(await session.getSuppliers(user, payload?.teamId));
  }
}

export class ChangeSupplier extends TeamCommand {
  static type = "supplier_change";
  static execute({ session, user, payload }) {
    return session.changeSupplier(user, payload?.requiredMaterialId, payload?.supplierId);
  }
}

export class BuyProductionLine extends TeamCommand {
  static type = "buy_production_line";
  static execute({ session, user, payload }) {
    return session.buyProductionLine(user, payload?.lineId);
  }
}

export class UpdateProductionLine extends TeamCommand {
  static type = "update_production_line";
  static execute({ session, user, payload }) {
    return session.updateProductionLine(user, payload ?? {});
  }
}

/** Standard families: the edits a viewer sees (room + a team's). */
export class GetStandardEdits extends TeamCommand {
  static type = "standard_edits_get";
  static async execute({ session, user, payload, reply }) {
    reply(await session.getStandardEdits(user, payload?.teamId));
  }
}

/** Standard families: one input cell (teacher → PREMISES, student → team inputs). */
export class StandardEdit extends TeamCommand {
  static type = "standard_edit";
  static execute({ session, user, payload }) {
    return session.standardEdit(user, payload ?? {});
  }
}

export class ResetStandardEdits extends TeamCommand {
  static type = "standard_edits_reset";
  static execute({ session, user }) {
    return session.resetStandardEdits(user);
  }
}

export const TEAM_COMMANDS = [
  ChooseTeam,
  MarkTeamReady,
  GetEmployees,
  CreateEmployee,
  UpdateEmployee,
  DeleteEmployee,
  GetSuppliers,
  ChangeSupplier,
  BuyProductionLine,
  UpdateProductionLine,
  GetStandardEdits,
  StandardEdit,
  ResetStandardEdits,
];
