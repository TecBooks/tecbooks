import { computeBalance } from "@/sims/project-feasibility/standard/calculations.js";
import StandardSections from "./StandardSections.jsx";

export default function Balance({ project, currency }) {
  const { sections } = computeBalance(project?.cbm, currency);
  return <StandardSections sections={sections} />;
}
