-- Share of a supplier's parts that pass quality (0-1]. The financial model
-- pays for the scrap too: cost per good unit = unit price / quality_yield.
--
-- Values below are TEST data, like the rest of the catalog (0018).

ALTER TABLE suppliers ADD COLUMN quality_yield REAL NOT NULL DEFAULT 1
  CHECK (quality_yield > 0 AND quality_yield <= 1);

UPDATE suppliers SET quality_yield = 0.94 WHERE name = 'Shenzhen Precision Parts';
UPDATE suppliers SET quality_yield = 0.98 WHERE name = 'Guadalajara Industrial';
UPDATE suppliers SET quality_yield = 0.97 WHERE name = 'Monterrey Componentes';
UPDATE suppliers SET quality_yield = 0.99 WHERE name = 'Detroit Motion Systems';
UPDATE suppliers SET quality_yield = 0.995 WHERE name = 'Stuttgart Praezision';
UPDATE suppliers SET quality_yield = 0.95 WHERE name = 'Pune Engineering Works';
UPDATE suppliers SET quality_yield = 0.995 WHERE name = 'Osaka Micro Devices';
UPDATE suppliers SET quality_yield = 0.98 WHERE name = 'Queretaro Fabricacion';
