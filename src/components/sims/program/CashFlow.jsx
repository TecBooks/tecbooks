import React from "react";
import { Alert } from "@mui/material";
import CollapsibleSection from "@/components/global/CollapsibleSection";
import CashTable from "@/sims/project-feasibility/costTable/CashTable.jsx";
import OutflowsTable from "@/sims/project-feasibility/costTable/OutflowsTable.jsx";
import ProjectEvaluationSummary from "@/sims/project-feasibility/costTable/ProjectEvaluationSummary.jsx";
import NetFlowGraph from "@/sims/project-feasibility/costTable/NetFlowGraph.jsx";
import { buildCostOfSales } from "@/sims/project-feasibility/costTable/buildCostOfSales.js";

function CashFlow({ project, currency }) {
  let error = null;
  try {
    error = buildCostOfSales(project.cbm).error ?? null;
  } catch (caught) {
    error = caught?.message || "Could not compute the cash flow from the available data.";
  }
  if (error) {
    return <Alert severity="error" sx={{ fontSize: 18 }}>{error}</Alert>;
  }

  return (
    <>
      <CollapsibleSection title="Cash Inflows" defaultExpanded>
        <CashTable project={project} currency={currency}/>
      </CollapsibleSection>
      <CollapsibleSection title="Cash Outflows">
        <OutflowsTable project={project} currency={currency}/>
      </CollapsibleSection>
      <CollapsibleSection title="Net Flow Graph">
        <NetFlowGraph project={project} currency={currency}/>
      </CollapsibleSection>
      <CollapsibleSection title="TREMA / TIR / VNA">
        <ProjectEvaluationSummary project={project} currency={currency}/>
      </CollapsibleSection>
    </>
  );
}

export default CashFlow;
