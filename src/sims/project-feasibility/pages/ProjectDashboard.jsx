import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import {
  Alert,
  Box,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  Typography,
  FormControl, 
  Select, 
  MenuItem,
  InputLabel,
} from "@mui/material";
import Construction from "@mui/icons-material/Construction";
import Outflows from "@/components/sims/program/Outflows";
import Income from "@/components/sims/program/Income";
import Ratios from "@/components/sims/program/Ratios";
import Balance from "@/components/sims/program/Balance";
import CashFlow from "@/components/sims/program/CashFlow";
import FinancialRatios from "@/components/sims/program/FinancialRatios";
import StandardIncome from "@/components/sims/program/standard/Income.jsx";
import StandardOutflows from "@/components/sims/program/standard/Outflows.jsx";
import StandardRatios from "@/components/sims/program/standard/Ratios.jsx";
import StandardCashFlow from "@/components/sims/program/standard/CashFlow.jsx";
import StandardBalance from "@/components/sims/program/standard/Balance.jsx";
import StandardFinancialRatios from "@/components/sims/program/standard/FinancialRatios.jsx";
import { isStandardProject } from "../standard/isStandardProject.js";
import useFeasibilityModel from "@/hooks/sims/project/useFeasibilityModel";
import { PageTour } from "@/tours/PageTour";
import TourButton from "@/components/global/TourButton";
import ExportButton from "@/components/global/ExportButton.jsx";
import {
  buildWorkbook,
  collectSheets,
  downloadWorkbook,
} from "@/utils/sims/excelExport.js";
import { projectYears } from "../constants";
import {
  findProgramProject,
  projectDisplayName,
} from "../model/programExtractors";
import { usePrograms } from "./ProgramsContext.jsx";
import {
  costTableEditsSlice,
  operatingExpenseEditsSlice,
  financialResultEditsSlice,
  taxesEditsSlice,
  cashFlowEditsSlice,
  outflowEditsSlice,
} from "@/store/costTable.store";
import {
  currentActivesSlice,
  deferedActivesSlice,
  currentPassiveSlice,
  longTermPassiveSlice,
  equitySlice,
} from "@/store/balance.store";

class StatementErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <Alert severity="error" sx={{ fontSize: 18 }}>
          This statement can&apos;t be calculated. The project is missing
          information these tables need. {this.state.error.message}
        </Alert>
      );
    }
    return this.props.children;
  }
}

const TABS = [
  // { id: "premises", label: "Premises" },
  { id: "inflows", label: "Inflows" },
  { id: "outflows", label: "Outflows" },
  { id: "income-statement", label: "Income Statement" },
  { id: "cash-flows", label: "Cash Flows" },
  { id: "balance", label: "Balance Sheet" },
  { id: "ratios", label: "Ratios" },
];

const LIVE_TAB_IDS = new Set([
  "inflows",
  "outflows",
  "income-statement",
  "cash-flows",
  "balance",
  "ratios",
]);

const projectDashboardTour = new PageTour([
  {
    element: "#project-dashboard-tabs",
    popover: {
      title: "Financial statements",
      description:
        "Switch between Inflows, Outflows, Income Statement, Cash Flows, Balance Sheet and Ratios.",
    },
  },
  {
    element: "#project-dashboard-content",
    popover: {
      title: "Tab contents",
      description:
        "Inflows, Outflows, Income Statement, Cash Flows, Balance Sheet and Ratios all load this project's live tables.",
    },
  },
]);

// const PREMISE_ROWS = [
//   "Exchange rate at close (USD)",
//   "National leading rate",
//   "National inflation",
//   "ISR rate",
//   "PTU rate",
//   "Direct product cost %",
//   "Indirect product cost %",
//   "Sales expense %",
//   "Administration %",
// ];

const BALANCE_ROWS = ["Activo", "Pasivo", "Capital", "Total"];

const PLACEHOLDER_TABS = {
  // premises: { rows: PREMISE_ROWS, years: HORIZON_YEARS, blank: true },
};

function MockStatement({ title, rows, years, blank = false }) {
  return (
    <Box sx={{ mt: 2 }}>
      {!blank && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
          <Construction sx={{ color: "#c77800" }} />
          <Typography sx={{ color: "#073a5a" }}>
            {title} — under construction
          </Typography>
        </Box>
      )}
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ fontWeight: 700 }}>Concept</TableCell>
            {years.map((year) => (
              <TableCell key={year} align="right" sx={{ fontWeight: 700 }}>
                {year}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row}>
              <TableCell>{row}</TableCell>
              {years.map((year) => (
                <TableCell key={year} align="right">
                  —
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

// Resolves when predicate() is true, or after timeoutMs (never throws).
function waitUntil(predicate, timeoutMs = 15000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (predicate() || Date.now() - started > timeoutMs) resolve();
      else setTimeout(tick, 250);
    };
    tick();
  });
}

function ProjectDashboard() {
  const { programId, projectId } = useParams();
  const { programs, status } = usePrograms();
  const [tab, setTab] = useState(0);
  const { program, project } = findProgramProject(
    programs,
    programId,
    projectId,
  );
  const [currency, setCurrency] = useState("MXN");

  // Shared by Cost Table + Operating Expenses + Financial Result + Taxes +
  // Profit Summary + Balance Sheet (Current/Defered Actives, Passives,
  // Equity) so an edit in one is instantly visible in every other table/
  // statement that reads it (RF-54-07/RF-55/RF-56/RF-57/RF-Balance) - fresh
  // store per project so nothing leaks when navigating the sidebar.
  // Separate slices (not one) so a custom row added to one table isn't also
  // summed into another's total. Hook must run before the early returns below.
  const editsStore = React.useMemo(
    () =>
      configureStore({
        reducer: {
          [costTableEditsSlice.name]: costTableEditsSlice.reducer,
          [operatingExpenseEditsSlice.name]: operatingExpenseEditsSlice.reducer,
          [financialResultEditsSlice.name]: financialResultEditsSlice.reducer,
          [taxesEditsSlice.name]: taxesEditsSlice.reducer,
          [cashFlowEditsSlice.name]: cashFlowEditsSlice.reducer,
          [outflowEditsSlice.name]: outflowEditsSlice.reducer,
          [currentActivesSlice.name]: currentActivesSlice.reducer,
          [deferedActivesSlice.name]: deferedActivesSlice.reducer,
          [currentPassiveSlice.name]: currentPassiveSlice.reducer,
          [longTermPassiveSlice.name]: longTermPassiveSlice.reducer,
          [equitySlice.name]: equitySlice.reducer,
        },
      }),
    [project?.id],
  );
  const contentRef = React.useRef(null);

  // Full project: visits every tab in turn, waits for its tables/charts to
  // render, collects them, then restores the tab the user was on.
  const exportFullProject = async (progress = () => {}) => {
    const original = tab;
    const sheets = [];
    try {
      for (let index = 0; index < TABS.length; index += 1) {
        const id = TABS[index].id;
        progress(`Reading ${TABS[index].label} (${index + 1} of ${TABS.length})…`);
        setTab(index);
        await waitUntil(() => {
          const el = contentRef.current;
          return el?.dataset.tab === id && el.querySelector("table, svg, canvas") !== null;
        });
        // Let charts finish their animation before they are captured.
        await new Promise((resolve) => setTimeout(resolve, 400));
        sheets.push(...(await collectSheets(contentRef.current, TABS[index].label)));
      }
    } finally {
      setTab(original);
    }
    progress("Building the Excel file…");
    const name = `${projectDisplayName(project)}-full-project`;
    await downloadWorkbook(await buildWorkbook(sheets), name);
  };

  if (status === "loading") return null;

  if (status === "error") {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">Couldn't load the programs.</Alert>
      </Box>
    );
  }

  if (!program || !project) {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="warning">Project not found.</Alert>
      </Box>
    );
  }

  const activeTab = TABS[tab];

  return (
    <Box sx={{ p: 4, textAlign: "left" }}>
      <Typography variant="overline" sx={{ color: "#073a5a", fontSize: 15 }}>
        {program.name}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
        <Typography
          variant="h5"
          sx={{ fontWeight: 700, fontSize: 33, color: "#073a5a", mb: 0 }}
        >
          {projectDisplayName(project)}
        </Typography>
        <TourButton tour={projectDashboardTour} />
        <FormControl size="small" sx={{ minWidth: 160, ml: "auto", "& .MuiInputLabel-root": { fontSize: 18 }, "& .MuiSelect-select": { fontSize: 18 }, "& .MuiMenuItem-root": { fontSize: 18 } }}>
          <InputLabel id="currency-label">Currency</InputLabel>

          <Select
            labelId="currency-label"
            id="filter"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            label="Currency"
          >
            <MenuItem value="MXN">MXN</MenuItem>
            <MenuItem value="EUR">EUR</MenuItem>
            <MenuItem value="USD">USD</MenuItem>
          </Select>
        </FormControl>
        <ExportButton
          getRoot={() => contentRef.current}
          fileName={`${projectDisplayName(project)}-${activeTab.id}`}
          label="Download Excel"
        />
        <ExportButton
          onExport={exportFullProject}
          label="Download full project"
        />
      </Box>

      <Tabs
        id="project-dashboard-tabs"
        value={tab}
        onChange={(_, next) => setTab(next)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{
          borderBottom: 1,
          borderColor: "divider",
          "& .MuiTab-root": { fontSize: 18, minHeight: 48 },
        }}
      >
        {TABS.map((item) => (
          <Tab key={item.id} label={item.label} />
        ))}
      </Tabs>

      <Box id="project-dashboard-content" ref={contentRef} data-tab={activeTab.id}>
        <Box sx={{ mt: 2 }}>
          <Provider store={editsStore}>
            <TabContent
              activeTab={activeTab}
              programId={programId}
              projectId={projectId}
              project={project}
              currency={currency}
            />
          </Provider>
        </Box>
      </Box>
    </Box>
  );
}

function TabContent({ activeTab, programId, projectId, project, currency }) {
  const placeholder = PLACEHOLDER_TABS[activeTab.id];
  const { data: cbm, isPending, isError } = useFeasibilityModel(
    LIVE_TAB_IDS.has(activeTab.id) ? project.gameId : undefined,
    "MXN",
    currency,
  );
  const projectWithCbm = { ...project, cbm };

  useEffect(() => {
    if (!cbm) return;
    console.log("[TecBooks] project CBM", {
      programId,
      projectId,
      gameId: project.gameId,
      name: project.name,
      cbm,
    });
  }, [cbm, programId, projectId, project.gameId, project.name]);

  if (placeholder) {
    return (
      <MockStatement
        key={`${programId}-${projectId}-${activeTab.id}`}
        title={activeTab.label}
        rows={placeholder.rows}
        years={placeholder.years}
        blank={placeholder.blank}
      />
    );
  }

  if (!project.gameId) {
    return (
      <Alert severity="warning" sx={{ fontSize: 18 }}>
        This project has no game id, so its tables cannot load from the
        database.
      </Alert>
    );
  }

  if (isPending)
    return <Typography sx={{ mt: 2, fontSize: 20 }}>Loading project data…</Typography>;

  if (isError || !cbm) {
    return (
      <Alert severity="error" sx={{ fontSize: 18 }}>
        Couldn&apos;t load this project&apos;s rows from the server.
      </Alert>
    );
  }

  if (isStandardProject(projectWithCbm)) {
    if (activeTab.id === "inflows") return <StandardIncome project={projectWithCbm} currency={currency} />;
    if (activeTab.id === "outflows") return <StandardOutflows project={projectWithCbm} currency={currency} />;
    if (activeTab.id === "income-statement") return <StandardRatios project={projectWithCbm} currency={currency} />;
    if (activeTab.id === "cash-flows") return <StandardCashFlow project={projectWithCbm} currency={currency} />;
    if (activeTab.id === "balance") return <StandardBalance project={projectWithCbm} currency={currency} />;
    if (activeTab.id === "ratios") return <StandardFinancialRatios project={projectWithCbm} currency={currency} />;
  }

  if (activeTab.id === "inflows") return <Income project={projectWithCbm} currency={currency}/>;
  if (activeTab.id === "outflows") return <Outflows project={projectWithCbm} currency={currency}/>;
  if (activeTab.id === "income-statement") return <Ratios project={projectWithCbm} currency={currency}/>;
  if (activeTab.id === "cash-flows" || activeTab.id === "balance" || activeTab.id === "ratios") {
    const panel =
      activeTab.id === "cash-flows" ? (
        <CashFlow project={projectWithCbm} currency={currency} />
      ) : activeTab.id === "balance" ? (
        <Balance project={projectWithCbm} currency={currency} />
      ) : (
        <FinancialRatios project={projectWithCbm} currency={currency} />
      );
    return (
      <StatementErrorBoundary key={`${projectId}-${activeTab.id}`}>
        {panel}
      </StatementErrorBoundary>
    );
  }

  return (
    <MockStatement
      key={`${programId}-${projectId}-${activeTab.id}`}
      title={activeTab.label}
      rows={BALANCE_ROWS}
      years={projectYears(projectWithCbm?.cbm).slice(0, 4)}
    />
  );
}

export default ProjectDashboard;
