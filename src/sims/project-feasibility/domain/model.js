// Calculation entry point (no workbook readers - those import the parser,
// which imports the calculations through coherenceChecks: keeping them apart
// avoids an import cycle). Importing this module registers every family model.
import { Project } from './Project.js'
import { FeasibilityModel } from './models/FeasibilityModel.js'
import './models/ManufacturingModel.js'
import './models/TransformativeModel.js'
import './models/EducationModel.js'
import './models/RealEstateModel.js'
import './models/AgribusinessModel.js'

/** The calculation for a CBM (JSON): `Project.fromCbm(cbm)` → its family's model. */
export function feasibilityModelFor(cbm) {
  return FeasibilityModel.forProject(Project.fromCbm(cbm))
}

export { Project, FeasibilityModel }
