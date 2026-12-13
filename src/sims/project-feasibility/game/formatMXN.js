// Game room amounts are MXN (see patterns.md, "Team decisions → numbers").
export const formatMXN = (amount) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(amount);
