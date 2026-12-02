import { useMemo } from "react";
import TableContainer from "@/components/global/TableContainer";
import CollapsibleSection from "@/components/global/CollapsibleSection";
import { computeInflows } from "@/sims/project-feasibility/standard/calculations.js";
import StandardSections from "./StandardSections.jsx";

export default function Income({ project, currency }) {
  const { years, sections } = computeInflows(project?.cbm, currency);
  const columns = useMemo(
    () => [
      { key: "concept", label: "" },
      ...(years ?? []).map((year) => ({
        key: String(year),
        label: String(year),
        align: "right",
        type: "currency",
      })),
    ],
    [years],
  );

  if (!years?.length) return <StandardSections sections={sections} />;

  const byId = Object.fromEntries(sections.map((section) => [section.id, section]));

  return (
    <div className="flex flex-col mt-3 p-3">
      <p className="mb-3 text-[17.5px] text-slate-500">
        Sales are volume times the stored price, plus other income. Capital
        contributions are shown underneath and are not part of total income.
        Unit costs split shared labor and services by each product's share of sales.
      </p>

      <CollapsibleSection title="Sales & Unit Profit Margin" defaultExpanded>
        <TableContainer
          columns={columns}
          sections={[byId.sales, byId["unit-profit"]]}
          layout="fixed"
          currency={currency || project?.cbm?.general?.currency}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Unit Costs & Unit Price" defaultExpanded>
        <TableContainer
          columns={columns}
          sections={[byId["unit-costs"], byId["unit-price"]]}
          layout="fixed"
          currency={currency || project?.cbm?.general?.currency}
        />
      </CollapsibleSection>
    </div>
  );
}
