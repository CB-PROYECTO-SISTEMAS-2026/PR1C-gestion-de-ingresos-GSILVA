ALTER TABLE withdrawal_requests
  ADD COLUMN event_id BIGINT REFERENCES events(id) ON DELETE NO ACTION ON UPDATE NO ACTION;

CREATE INDEX idx_withdrawal_user_event_status
  ON withdrawal_requests(user_id, event_id, status);
