import { feasibilityModelFor } from "../domain/model.js";

/**
 * Balance Sheet passives (base values): long-term = the RF-56 loan's pending
 * principal + that year's interest. Thin wrapper over FeasibilityModel.passives().
 */
function computePassives(project) {
  return feasibilityModelFor(project).passives();
}

export default computePassives;
