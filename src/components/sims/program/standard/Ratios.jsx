import { computeIncomeStatement } from "@/sims/project-feasibility/standard/calculations.js";
import StandardSections from "./StandardSections.jsx";

export default function Ratios({ project, currency }) {
  const { sections } = computeIncomeStatement(project?.cbm, currency);
  return <StandardSections sections={sections} />;
}
