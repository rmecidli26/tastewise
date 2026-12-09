-- A reservation can be closed early by the admin ("guests left", the table is free again): status "completed"
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'reservations'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE reservations DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE reservations ADD CONSTRAINT reservations_status_check
  CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'completed'));
