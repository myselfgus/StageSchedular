-- InfinitePay Checkout Integrado, alongside Mercado Pago (nothing removed).
ALTER TABLE appointments ADD COLUMN pay_provider TEXT NOT NULL DEFAULT 'mercadopago';
ALTER TABLE appointments ADD COLUMN ip_link_url TEXT;
ALTER TABLE appointments ADD COLUMN ip_slug TEXT;
ALTER TABLE appointments ADD COLUMN ip_transaction_nsu TEXT;
ALTER TABLE appointments ADD COLUMN ip_receipt_url TEXT;
ALTER TABLE appointments ADD COLUMN ip_capture_method TEXT;
ALTER TABLE appointments ADD COLUMN ip_paid_amount_cents INTEGER;
