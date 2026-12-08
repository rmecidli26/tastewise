-- Admins delete a guest's reservation only with a code emailed to that guest: purpose "delete_res_<id>"
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'verification_codes'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%purpose%'
  LOOP
    EXECUTE format('ALTER TABLE verification_codes DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE verification_codes ADD CONSTRAINT verification_codes_purpose_check
  CHECK (purpose IN ('verify_email', 'reset_password') OR purpose LIKE 'delete_res_%');
