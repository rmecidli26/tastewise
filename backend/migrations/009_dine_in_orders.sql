-- Third order type: "dinein" (guest orders at the table, staff only serves the food)
DO $$
DECLARE c record;
BEGIN
  -- drop the old fulfillment checks whatever they are called
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'orders'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%fulfillment%'
  LOOP
    EXECUTE format('ALTER TABLE orders DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS table_no TEXT;

ALTER TABLE orders ADD CONSTRAINT orders_fulfillment_check CHECK (fulfillment IN ('pickup', 'delivery', 'dinein'));
ALTER TABLE orders ADD CONSTRAINT orders_delivery_address_check CHECK (fulfillment <> 'delivery' OR address IS NOT NULL);
ALTER TABLE orders ADD CONSTRAINT orders_table_check       CHECK (fulfillment <> 'dinein' OR (table_no IS NOT NULL AND length(table_no) BETWEEN 1 AND 10));
