import { feasibilityModelFor } from "../domain/model.js";

/**
 * Balance Sheet actives (base values, no user overrides): current actives,
 * initial investment, fixed assets by category and total, deferred actives.
 * Thin wrapper over FeasibilityModel.actives().
 */
function computeActives(project) {
  return feasibilityModelFor(project).actives();
}

export default computeActives;
