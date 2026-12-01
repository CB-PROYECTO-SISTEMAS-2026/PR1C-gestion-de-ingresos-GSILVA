ALTER TABLE orders
  ADD COLUMN total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE tickets
  ADD COLUMN unit_price_snapshot NUMERIC(12, 2);
