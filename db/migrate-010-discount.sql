-- Desconto em centavos sobre amount_cents (InfinitePay: vira options.discounts percentual em Pix e cartão)
ALTER TABLE appointments ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0;
