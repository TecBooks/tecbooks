import {
  changeTeamSupplier,
  partCostsFor,
  seedTeamSuppliers,
  teamSupplierView,
} from "../services/team-suppliers.service.js";

/**
 * The project's BOM + supplier catalog (`supplierSetup`) and every team's
 * supplier per part (`teamSuppliers`). Novus families only. Price rules:
 * services/team-suppliers.service.js.
 */
export class TeamSuppliers {
  #setup;
  #assignments;

  constructor(setup, assignments) {
    this.#setup = setup;
    this.#assignments = assignments ?? {};
  }

  static seed(setup, teams) {
    return new TeamSuppliers(setup, seedTeamSuppliers(teams, setup));
  }

  get setup() {
    return this.#setup;
  }

  get assignments() {
    return this.#assignments;
  }

  change(teamId, requiredMaterialId, supplierId) {
    const next = changeTeamSupplier(this.#assignments[teamId] ?? {}, this.#setup, requiredMaterialId, supplierId);
    return new TeamSuppliers(this.#setup, { ...this.#assignments, [teamId]: next });
  }

  /** What the BOM list and map show for one team. */
  view(teamId) {
    return teamSupplierView(this.#setup, this.#assignments[teamId]);
  }

  /** { [teamId]: { [requiredMaterialId]: cost per good unit } } for the model. */
  partCostsByTeam() {
    return Object.fromEntries(
      Object.entries(this.#assignments).map(([teamId, assignment]) => [teamId, partCostsFor(assignment)]),
    );
  }
}
