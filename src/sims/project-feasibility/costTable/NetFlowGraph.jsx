import React from "react";
import useCashFlow from "@/hooks/sims/project/useFlow.js";
import NetFlowChart from "./NetFlowChart.jsx";

function NetFlowGraph({ project, currency }) {
  const { netFlow } = useCashFlow(project);
  return <NetFlowChart flowByYear={netFlow} currency={currency} title="Net Flow" />;
}

export default NetFlowGraph;
