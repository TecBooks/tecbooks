export const PRODUCTION_LINE_FIELDS = [
  {
    field: "qualityYield",
    label: "Quality yield",
    min: 0.01,
    max: 1,
    step: 0.01,
    unit: "",
  },
  {
    field: "secondsPerUnit",
    label: "Seconds x unit",
    min: 1,
    step: 1,
    unit: "segundos",
  },
  {
    field: "hoursShift",
    label: "Hours / shift",
    min: 0.25,
    max: 24,
    step: 0.25,
    unit: "horas",
  },
  {
    field: "shifts",
    label: "Shifts / day",
    min: 1,
    max: 24,
    step: 1,
    unit: "turnos",
  },
  {
    field: "weekWorkingDays",
    label: "Working days / week",
    min: 1,
    max: 7,
    step: 1,
    unit: "días",
  },
  {
    field: "monthsWorkingWeeks",
    label: "Working weeks / month",
    min: 1,
    max: 5,
    step: 1,
    unit: "semanas",
  },
  {
    field: "yearWorkingMonths",
    label: "Working months / year",
    min: 1,
    max: 12,
    step: 1,
    unit: "meses",
  },
];

export function getProductionFieldLimits(field, line) {
  const config = PRODUCTION_LINE_FIELDS.find((entry) => entry.field === field);
  if (!config) return { min: 0, max: 0, step: 1 };

  if (field === "hoursShift") {
    return { ...config, max: Math.min(config.max, 24 / line.shifts) };
  }
  if (field === "shifts") {
    return { ...config, max: Math.min(config.max, Math.floor(24 / line.hoursShift)) };
  }
  return config;
}

export function validateProductionLineField(field, rawValue, line) {
  const limits = getProductionFieldLimits(field, line);
  const raw = String(rawValue).trim();
  const range = `Rango permitido: ${formatNumber(limits.min)}–${
    Number.isFinite(limits.max) ? formatNumber(limits.max) : "sin límite"
  }${limits.unit ? ` ${limits.unit}` : ""}.`;

  if (!raw) return { error: `Ingresa un valor. ${range}` };
  const value = Number(raw);
  if (!Number.isFinite(value)) return { error: `Ingresa un número válido. ${range}` };
  if (value < limits.min || value > limits.max) {
    return { error: range };
  }
  if (!isStepAligned(value, limits.step)) {
    return {
      error: `Usa incrementos de ${formatNumber(limits.step)}. ${range}`,
    };
  }
  return { value, error: "" };
}

function isStepAligned(value, step) {
  const quotient = value / step;
  return Math.abs(quotient - Math.round(quotient)) < 1e-8;
}

function formatNumber(value) {
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(
    value,
  );
}
