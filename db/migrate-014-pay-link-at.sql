-- Momento em que o link de pagamento do horário foi gerado (ISO). O link vale só nesse dia.
ALTER TABLE appointments ADD COLUMN pay_link_at TEXT;
-- Linhas antigas: o dia da criação do horário.
UPDATE appointments SET pay_link_at = created_at WHERE pay_link_at IS NULL;
