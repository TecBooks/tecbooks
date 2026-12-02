import { computeInflows } from "@/sims/project-feasibility/standard/calculations.js";
import StandardSections from "./StandardSections.jsx";

export default function Income({ project, currency }) {
  const { sections } = computeInflows(project?.cbm, currency);
  return <StandardSections sections={sections} />;
}
