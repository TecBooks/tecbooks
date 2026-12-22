import { feasibilityModelFor } from "../domain/model.js";

/**
 * Current actives: cash and bank = year-end cash balance; inventory, deposits
 * and stocks are placeholders (see FeasibilityModel.currentActives()).
 */
function computeCurrentActives(project) {
  return feasibilityModelFor(project).currentActives();
}

export default computeCurrentActives;
