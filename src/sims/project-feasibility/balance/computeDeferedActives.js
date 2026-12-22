import { feasibilityModelFor } from "../domain/model.js";

/** Deferred actives (insurance): no source field - zeros, override only. */
function computeDeferedActives(project) {
  return feasibilityModelFor(project).deferredActives();
}

export default computeDeferedActives;
