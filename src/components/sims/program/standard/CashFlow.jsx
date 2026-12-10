import { computeCashFlow } from "@/sims/project-feasibility/standard/calculations.js";
import StandardSections from "./StandardSections.jsx";

export default function CashFlow({ project, currency }) {
  const { sections } = computeCashFlow(project?.cbm, currency);
  return <StandardSections sections={sections} />;
}
