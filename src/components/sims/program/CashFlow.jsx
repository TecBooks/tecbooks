import React from "react";
import CollapsibleSection from "@/components/global/CollapsibleSection";
import CashTable from "@/sims/project-feasibility/costTable/CashTable.jsx";
import OutflowsTable from "@/sims/project-feasibility/costTable/OutflowsTable.jsx";
import ProjectEvaluationSummary from "@/sims/project-feasibility/costTable/ProjectEvaluationSummary.jsx";
import NetFlowGraph from "@/sims/project-feasibility/costTable/NetFlowGraph.jsx";

function CashFlow({ project, currency, readOnly = false, gameRiskPremium }) {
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
      <CollapsibleSection title="MARR / IRR / NPV">
        <ProjectEvaluationSummary
          project={project}
          currency={currency}
          readOnly={readOnly}
          gameRiskPremium={gameRiskPremium}
        />
      </CollapsibleSection>
    </>
  );
}

export default CashFlow;
