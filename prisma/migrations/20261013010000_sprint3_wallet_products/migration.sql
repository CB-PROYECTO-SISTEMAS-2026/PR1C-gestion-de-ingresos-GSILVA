-- Sprint 3 S3-01..08: preserve the existing ledger and product records.
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- A retry of a confirmed recharge must return its original result.
ALTER TABLE wallet_transactions ADD COLUMN IF NOT EXISTS operation_key VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_transactions_operation_key_key ON wallet_transactions(operation_key);

-- An original recharge may have at most one inverse ledger entry.
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_reversal_once
  ON wallet_transactions(related_transaction_id)
  WHERE type = 'REVERSION' AND related_transaction_id IS NOT NULL;
