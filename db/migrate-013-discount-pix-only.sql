-- Desconto só no Pix (InfinitePay): 1 = options.discounts só em pix; 0 = Pix e cartão
ALTER TABLE appointments ADD COLUMN discount_pix_only INTEGER NOT NULL DEFAULT 0;
