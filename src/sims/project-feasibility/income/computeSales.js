import { feasibilityModelFor } from "../domain/model.js";

/**
 * CO × raw-material cost per year (legacy - read only by the unused
 * computeFlow). Thin wrapper over FeasibilityModel.salesAtMaterialCost().
 */
function computeSales(project) {
  return feasibilityModelFor(project).salesAtMaterialCost();
}

export default computeSales;
