ALTER TABLE events ADD COLUMN bank_qr_asset_id BIGINT;
ALTER TABLE events ADD COLUMN bank_instructions TEXT;
ALTER TABLE events ADD CONSTRAINT fk_events_bank_qr_asset FOREIGN KEY (bank_qr_asset_id) REFERENCES media_assets(id) ON DELETE NO ACTION ON UPDATE NO ACTION;
CREATE INDEX idx_events_bank_qr_asset ON events(bank_qr_asset_id);
