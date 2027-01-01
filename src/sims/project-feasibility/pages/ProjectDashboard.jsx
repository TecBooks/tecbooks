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
  OutlinedInput,
} from "@mui/material";
import Construction from "@mui/icons-material/Construction";
import Outflows from "@/components/sims/program/Outflows";
import Income from "@/components/sims/program/Income";
import Ratios from "@/components/sims/program/Ratios";
import Balance from "@/components/sims/program/Balance";
import CashFlow from "@/components/sims/program/CashFlow";
import FinancialRatios from "@/components/sims/program/FinancialRatios";
import useFeasibilityModel from "@/hooks/sims/project/useFeasibilityModel";
import { applyTeamDecisions } from "../game/teamDecisions";
import { PageTour } from "@/tours/PageTour";
import TourButton from "@/components/global/TourButton";
import ExportButton from "@/components/global/ExportButton.jsx";
import {
  buildWorkbook,
  collectSheets,
  downloadWorkbook,
} from "@/utils/sims/excelExport.js";
import { projectYears } from "../timeline.js";
import convertCurrency from "../utils/currencyExchange";
import ProductionLinesPanel from "../components/ProductionLinesPanel";
import {
  findProgramProject,
  projectDisplayName,
} from "../model/programExtractors";
import { usePrograms } from "./ProgramsContext.jsx";
import StandardDashboard from "../standard/StandardDashboard.jsx";
import TransformativeOperations from "../standard/TransformativeOperations.jsx";
import { standardTabsFor } from "../standard/standardLayout.js";
import { partCostsFromSuppliers } from "@/hooks/sims/project/useTeamOverview";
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

const TABS = [
  // { id: "premises", label: "Premises" },
  { id: "inflows", label: "Inflows" },
  { id: "outflows", label: "Outflows" },
  { id: "income-statement", label: "Income Statement" },
  { id: "cash-flows", label: "Cash Flows" },
  { id: "balance", label: "Balance Sheet" },
  { id: "ratios", label: "Ratios" },
];

const TRANSFORMATIVE_TABS = [...TABS, { id: "production-operations", label: "Production Operations" }];

const READ_ONLY_GAME = Object.freeze({ edits: {}, canEdit: () => false });

const LIVE_TAB_IDS = new Set([
  "inflows",
  "outflows",
  "income-statement",
  "cash-flows",
  "balance",
  "ratios",
  "production-operations",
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

// Calculator: mounted with no props (route programs/:programId/:projectId).
// Game: GameLobby passes the room's project, live premises, the team's payroll
// and suppliers, the teams' production lines and the room's risk premium.
function ProjectDashboard({
  gameSelection,
  livePremises,
  liveEmployees,
  liveSuppliers,
  productionData,
  productionTeamId,
  readOnly = false,
  decisionsLocked = false,
  riskPremium,
  gameRules,
  standardGame,
  send,
  socketError,
} = {}) {
  const { programId, projectId } = useParams();
  const { programs, status } = usePrograms();
  const [tab, setTab] = useState(0);
  const dashboardProgramId = programId ?? gameSelection?.programId;
  const dashboardProjectId = projectId ?? gameSelection?.projectId;
  const routeProject = findProgramProject(programs, programId, projectId);
  const program = gameSelection
    ? { id: gameSelection.programId, name: gameSelection.programName }
    : routeProject.program;
  const project = gameSelection
    ? {
        id: gameSelection.projectId,
        programId: gameSelection.programId,
        name: gameSelection.projectName,
        gameId: gameSelection.gameId,
      }
    : routeProject.project;
  const [currency, setCurrency] = useState("MXN");
  const [currencyRate, setCurrencyRate] = useState(1);
  const [currencyError, setCurrencyError] = useState("");

  useEffect(() => {
    let active = true;
    if (!gameSelection || currency === "MXN") {
      setCurrencyRate(1);
      setCurrencyError("");
      return () => {
        active = false;
      };
    }

    setCurrencyRate(null);
    setCurrencyError("");
    convertCurrency("MXN", currency)
      .then((rate) => {
        if (active) setCurrencyRate(rate);
      })
      .catch((error) => {
        if (!active) return;
        setCurrencyRate(null);
        setCurrencyError(error.message);
      });

    return () => {
      active = false;
    };
  }, [currency, gameSelection]);

  const formatMoney = (amount) => {
    if (currencyRate === null) return "—";
    return new Intl.NumberFormat("es-MX", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount * currencyRate);
  };

  // Standard 1.0 families (Human Capital, Real Estate, Agribusiness) have their
  // own tabs, built from their family model (standard/StandardDashboard.jsx);
  // Manufacturing and Novus projects keep TABS.
  const { data: baseCbm, isPending: baseCbmPending } = useFeasibilityModel(project?.gameId, "MXN", "MXN");
  const standardTabs = standardTabsFor(baseCbm);
  // Transformative Processes = the Manufacturing tabs + its own operations.
  const tabs = standardTabs ?? (baseCbm?.metadata?.family === "TRANSFORMATIVE" ? TRANSFORMATIVE_TABS : TABS);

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
      for (let index = 0; index < tabs.length; index += 1) {
        const id = tabs[index].id;
        progress(`Reading ${tabs[index].label} (${index + 1} of ${tabs.length})…`);
        setTab(index);
        await waitUntil(() => {
          const el = contentRef.current;
          return el?.dataset.tab === id && el.querySelector("table, svg, canvas") !== null;
        });
        // Let charts finish their animation before they are captured.
        await new Promise((resolve) => setTimeout(resolve, 400));
        sheets.push(...(await collectSheets(contentRef.current, tabs[index].label)));
      }
    } finally {
      setTab(original);
    }
    progress("Building the Excel file…");
    const name = `${projectDisplayName(project)}-full-project`;
    await downloadWorkbook(await buildWorkbook(sheets), name);
  };

  if (!gameSelection && status === "loading") return null;

  if (!gameSelection && status === "error") {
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

  if (project.gameId && baseCbmPending) {
    return <Typography sx={{ p: 4, fontSize: 20 }}>Loading project data…</Typography>;
  }

  const activeTab = tabs[Math.min(tab, tabs.length - 1)];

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
        {gameSelection && (
          <FormControl
            size="small"
            variant="outlined"
            sx={{
              ml: "auto",
              width: 160,
              minWidth: 160,
              "& .MuiInputLabel-root": { fontSize: 18 },
              "& .MuiOutlinedInput-input": { fontSize: 18 },
            }}
          >
            <InputLabel htmlFor="team-balance">Balance</InputLabel>
            <OutlinedInput
              id="team-balance"
              label="Balance"
              readOnly
              value={
                productionData?.teams?.[productionTeamId]
                  ? formatMoney(
                      productionData.teams[productionTeamId].balance,
                    )
                  : "—"
              }
              title={currencyError || undefined}
              inputProps={{ "aria-live": "polite", "aria-label": "Balance" }}
            />
          </FormControl>
        )}
        <FormControl size="small" sx={{ minWidth: 160, ml: gameSelection ? 0 : "auto", "& .MuiInputLabel-root": { fontSize: 18 }, "& .MuiSelect-select": { fontSize: 18 }, "& .MuiMenuItem-root": { fontSize: 18 } }}>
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
        value={Math.min(tab, tabs.length - 1)}
        onChange={(_, next) => setTab(next)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{
          borderBottom: 1,
          borderColor: "divider",
          "& .MuiTab-root": { fontSize: 18, minHeight: 48 },
        }}
      >
        {tabs.map((item) => (
          <Tab key={item.id} label={item.label} />
        ))}
      </Tabs>

      <Box id="project-dashboard-content" ref={contentRef} data-tab={activeTab.id}>
        <Box sx={{ mt: 2 }}>
          <Provider store={editsStore}>
            {standardTabs ? (
              <StandardDashboard
                tab={activeTab}
                project={project}
                cbm={baseCbm}
                currency={currency}
                // In a game the edits are the room's (websocket), never the project's saved ones.
                game={gameSelection ? standardGame ?? READ_ONLY_GAME : undefined}
              />
            ) : (
              <TabContent
                activeTab={activeTab}
                programId={dashboardProgramId}
                projectId={dashboardProjectId}
                project={project}
                currency={currency}
                livePremises={livePremises}
                liveEmployees={liveEmployees}
                liveSuppliers={liveSuppliers}
                productionData={productionData}
                productionTeamId={productionTeamId}
                readOnly={readOnly}
                decisionsLocked={decisionsLocked}
                riskPremium={riskPremium}
                linesPanel={Boolean(gameSelection) && gameRules?.productionLines !== false}
                currencyError={currencyError}
                formatMoney={formatMoney}
                send={send}
                socketError={socketError}
              />
            )}
          </Provider>
        </Box>
      </Box>
    </Box>
  );
}

function TabContent({
  activeTab,
  programId,
  projectId,
  project,
  currency,
  livePremises,
  liveEmployees,
  liveSuppliers,
  productionData,
  productionTeamId,
  readOnly,
  decisionsLocked,
  riskPremium,
  linesPanel,
  currencyError,
  formatMoney,
  send,
  socketError,
}) {
  const placeholder = PLACEHOLDER_TABS[activeTab.id];
  // In a game with production lines (Manufacturing) Inflows is the lines panel.
  const showLinesPanel = linesPanel && activeTab.id === "inflows";
  const { data: cbm, isPending, isError } = useFeasibilityModel(
    LIVE_TAB_IDS.has(activeTab.id) && !showLinesPanel
      ? project.gameId
      : undefined,
    "MXN",
    currency,
  );
  // In a game: the teacher's live premises and the team's payroll and
  // suppliers (and production lines) replace the stored ones and every statement is recomputed - the
  // same applyTeamDecisions the worker uses to close each round's year. Room
  // amounts are MXN; cbm.currencyRate converts them to the selected currency.
  // Cost per good unit (price / supplier quality yield), same as the round close.
  const partCosts = React.useMemo(() => partCostsFromSuppliers(liveSuppliers), [liveSuppliers]);
  const lines = productionData?.teams?.[productionTeamId]?.lines;
  const projectWithCbm = React.useMemo(() => {
    if (!cbm) return { ...project, cbm };
    if (!livePremises && !liveEmployees && !partCosts && !lines) return { ...project, cbm };
    const decided = applyTeamDecisions(
      cbm,
      { premises: livePremises?.premises, employees: liveEmployees, partCosts, lines },
      cbm.currencyRate ?? 1,
    );
    return { ...project, cbm: decided };
  }, [project, cbm, livePremises, liveEmployees, partCosts, lines]);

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

  if (showLinesPanel) {
    return (
      <ProductionLinesPanel
        productionData={productionData}
        teamId={productionTeamId}
        employees={liveEmployees}
        readOnly={readOnly}
        locked={decisionsLocked}
        currencyError={currencyError}
        formatMoney={formatMoney}
        send={send}
        socketError={socketError}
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

  if (activeTab.id === "inflows") return <Income project={projectWithCbm} currency={currency}/>;
  if (activeTab.id === "outflows") return <Outflows project={projectWithCbm} currency={currency}/>;
  if (activeTab.id === "income-statement") return <Ratios project={projectWithCbm} currency={currency} readOnly={readOnly}/>;
  if (activeTab.id === "cash-flows") return <CashFlow project={projectWithCbm} currency={currency} readOnly={readOnly} gameRiskPremium={riskPremium ?? undefined}/>;
  if (activeTab.id === "balance") return <Balance project={projectWithCbm} currency={currency}/>;
  if (activeTab.id === "ratios") return <FinancialRatios project={projectWithCbm} currency={currency}/>;
  if (activeTab.id === "production-operations") return <TransformativeOperations cbm={cbm} currency={currency} />;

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
