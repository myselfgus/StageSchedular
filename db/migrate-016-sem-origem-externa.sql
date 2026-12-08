-- Remove a coluna de referência de agenda externa, que não é mais usada.
DROP INDEX IF EXISTS idx_appointments_external_ref;
ALTER TABLE appointments DROP COLUMN external_ref;
