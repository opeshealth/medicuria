-- M19, drawn "Move money" Fee: a bank or mobile-money fee charged on a transfer. The fee is posted in the transfer's own journal
-- (Dr destination amount-fee, Dr bank-charges account fee, Cr source amount); the bank-charges account is the M19 setting
-- bank_charges_account (SYSCOHADA 631 ships). Rows stay append-only (V518 guard).
ALTER TABLE medicuria_operations.m19_treasury_transfers
 ADD COLUMN fee_minor bigint NOT NULL DEFAULT 0 CHECK(fee_minor>=0),
 ADD COLUMN fee_account_code varchar(40);
ALTER TABLE medicuria_operations.m19_treasury_transfers
 ADD CONSTRAINT m19_transfer_fee_account CHECK((fee_minor=0)=(fee_account_code IS NULL)),
 ADD CONSTRAINT m19_transfer_fee_below_amount CHECK(fee_minor<amount_minor);
