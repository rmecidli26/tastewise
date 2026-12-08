-- Restaurant floor plan: tables (with seats and map position) and the tables held by each reservation
CREATE TABLE IF NOT EXISTS restaurant_tables (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  restaurant_id BIGINT   NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  code          TEXT     NOT NULL CHECK (char_length(code) BETWEEN 1 AND 10),
  seats         SMALLINT NOT NULL CHECK (seats BETWEEN 1 AND 12),
  zone          TEXT     NOT NULL DEFAULT 'main',
  shape         TEXT     NOT NULL DEFAULT 'rect' CHECK (shape IN ('rect', 'round')),
  x             SMALLINT NOT NULL,   -- centre on the 1000 x 620 plan
  y             SMALLINT NOT NULL,
  is_active     BOOLEAN  NOT NULL DEFAULT true,
  UNIQUE (restaurant_id, code)
);

CREATE TABLE IF NOT EXISTS reservation_tables (
  reservation_id BIGINT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  table_id       BIGINT NOT NULL REFERENCES restaurant_tables(id) ON DELETE RESTRICT,
  PRIMARY KEY (reservation_id, table_id)
);
CREATE INDEX IF NOT EXISTS reservation_tables_table_idx ON reservation_tables (table_id);

ALTER TABLE reservations ADD COLUMN IF NOT EXISTS duration_min SMALLINT NOT NULL DEFAULT 120;
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS reservations_reminder_idx ON reservations (reserved_at)
  WHERE status = 'confirmed' AND reminder_sent_at IS NULL;
