// Feasibility domain: the CBM as classes (see .agents/patterns.md "Feasibility domain").
// Calculations only? import from './model.js' (no parser in its import graph).
export { feasibilityModelFor } from './model.js'
export { YearSeries } from './YearSeries.js'
export {
  Project,
  Premises,
  Position,
  BusinessFamily,
  LaborClass,
  AssetClass,
  assetClassOf,
  normalizeCategoryLabel,
} from './Project.js'
export { Payroll } from './components/Payroll.js'
export { DepreciationSchedule } from './components/DepreciationSchedule.js'
export { Amortization } from './components/Amortization.js'
export { Evaluation } from './components/Evaluation.js'
export { FeasibilityModel } from './models/FeasibilityModel.js'
export { ManufacturingModel } from './models/ManufacturingModel.js'
export { StandardFamilyModel } from './models/StandardFamilyModel.js'
export { EducationModel } from './models/EducationModel.js'
export { RealEstateModel, RealEstateBusinessModel } from './models/RealEstateModel.js'
export { AgribusinessModel } from './models/AgribusinessModel.js'
export { Statement } from './statements/Statement.js'
export * as cashFlowRows from './statements/cashFlowRows.js'
export { WorkbookReader } from './readers/WorkbookReader.js'
export { NovusReader } from './readers/NovusReader.js'
export { StandardReader } from './readers/StandardReader.js'
export { standardModel, standardModelOf } from './readers/standard/standardModel.js'
export { PREMISE_KEYS, manufacturingParams } from './readers/standard/standardSections.js'
export { ReaderRegistry, readers, parseProjectFile } from './readers/ReaderRegistry.js'
