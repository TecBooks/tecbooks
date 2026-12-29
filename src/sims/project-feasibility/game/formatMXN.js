// Game room amounts are MXN (see patterns.md, "Team decisions → numbers").
export const formatMXN = (amount) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(amount);

// Money won is green, money lost is red (MUI palette keys); zero stays neutral.
export const moneyColor = (amount) =>
  !Number.isFinite(amount) || amount === 0 ? undefined : amount > 0 ? "success.main" : "error.main";
