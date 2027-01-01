// Pure supplier-assignment rules (no D1, no Cloudflare APIs), so they can be
// tested from the root test suite.
//
// A supplier can supply any BOM part. Its unit cost for a part is the part's
// Excel cost x the supplier's price_level, rounded to cents and never below
// one cent.

export function supplierUnitCost(excelCost, priceLevel) {
  const cost = Math.round(Number(excelCost) * Number(priceLevel) * 100) / 100;
  return Math.max(0.01, cost);
}

/**
 * What one GOOD part really costs: the price plus the scrap, i.e. price /
 * quality yield (0-1]. This is the cost the financial model uses. A missing
 * yield (catalog before migration 0021, rooms seeded before it) counts as 1.
 */
export function goodUnitCost(unitCost, qualityYield) {
  const yieldRate = Number(qualityYield);
  const safeYield = Number.isFinite(yieldRate) && yieldRate > 0 && yieldRate <= 1 ? yieldRate : 1;
  return Math.round((Number(unitCost) / safeYield) * 100) / 100;
}

/**
 * One supplier per BOM part, picked at random from the catalog.
 *
 * parts: [{ requiredMaterialId, price }]  (price = Excel cost of the part)
 * suppliers: [{ id, priceLevel }]
 * randomInt(n): integer in [0, n)
 *
 * Returns [{ requiredMaterialId, supplierId, unitCost }], one per part, in
 * the same order as `parts`.
 */
export function assignRandomSuppliers(parts, suppliers, randomInt) {
  if (!suppliers.length) return [];
  return parts.map((part) => {
    const supplier = suppliers[randomInt(suppliers.length)];
    return {
      requiredMaterialId: part.requiredMaterialId,
      supplierId: supplier.id,
      unitCost: supplierUnitCost(part.price, supplier.priceLevel),
    };
  });
}
