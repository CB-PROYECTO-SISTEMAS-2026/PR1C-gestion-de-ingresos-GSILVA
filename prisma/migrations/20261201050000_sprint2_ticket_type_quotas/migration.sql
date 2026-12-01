ALTER TABLE ticket_types
  ADD COLUMN quota INTEGER;

ALTER TABLE ticket_types
  ADD CONSTRAINT ticket_types_quota_positive CHECK (quota IS NULL OR quota > 0);
