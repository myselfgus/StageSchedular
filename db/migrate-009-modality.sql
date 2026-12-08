-- Presencial ou online (os horários existentes ficam online)
ALTER TABLE appointments ADD COLUMN modality TEXT NOT NULL DEFAULT 'online';
