import { computeRatios } from "@/sims/project-feasibility/standard/calculations.js";
import StandardSections from "./StandardSections.jsx";

export default function FinancialRatios({ project, currency }) {
  const { sections } = computeRatios(project?.cbm, currency);
  return <StandardSections sections={sections} />;
}