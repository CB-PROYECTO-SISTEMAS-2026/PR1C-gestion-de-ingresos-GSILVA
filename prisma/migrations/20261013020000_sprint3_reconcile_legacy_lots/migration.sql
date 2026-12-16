-- A legacy purchase had an allocation but did not reduce remaining_amount.
-- Only untouched lots with recorded debits are reconciled; historical ledger
-- entries and allocations remain unchanged.
WITH debits AS (
  SELECT lot_id, SUM(amount) AS amount
  FROM transaction_allocations
  WHERE amount < 0
  GROUP BY lot_id
)
UPDATE wallet_lots AS lot
SET remaining_amount = lot.original_amount + debits.amount
FROM debits
WHERE lot.id = debits.lot_id
  AND lot.remaining_amount = lot.original_amount
  AND lot.original_amount + debits.amount >= 0;
