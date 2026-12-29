-- Global supplier catalog. Any project's BOM part can be supplied by any of
-- these suppliers; the price a supplier charges for a part is the part's Excel
-- cost x price_level (computed when the game assigns suppliers, not stored here).
--
-- Sample data: the rows below are TEST data (names, places and price levels are
-- invented). Replace them with the real catalog before production use.

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  country TEXT NOT NULL,
  city TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  price_level REAL NOT NULL CHECK (price_level > 0)
);

INSERT INTO suppliers (id, name, country, city, latitude, longitude, price_level) VALUES
  (1, 'Shenzhen Precision Parts', 'China', 'Shenzhen', 22.5431, 114.0579, 0.88),
  (2, 'Guadalajara Industrial', 'Mexico', 'Guadalajara', 20.6597, -103.3496, 1.02),
  (3, 'Monterrey Componentes', 'Mexico', 'Monterrey', 25.6866, -100.3161, 0.97),
  (4, 'Detroit Motion Systems', 'United States', 'Detroit', 42.3314, -83.0458, 1.18),
  (5, 'Stuttgart Praezision', 'Germany', 'Stuttgart', 48.7758, 9.1829, 1.25),
  (6, 'Pune Engineering Works', 'India', 'Pune', 18.5204, 73.8567, 0.92),
  (7, 'Osaka Micro Devices', 'Japan', 'Osaka', 34.6937, 135.5023, 1.10),
  (8, 'Queretaro Fabricacion', 'Mexico', 'Queretaro', 20.5888, -100.3899, 1.00);
