import { computeOutflows } from "@/sims/project-feasibility/standard/calculations.js";
import StandardSections from "./StandardSections.jsx";

export default function Outflows({ project, currency }) {
  const { sections } = computeOutflows(project?.cbm, currency);
  return <StandardSections sections={sections} />;
}
