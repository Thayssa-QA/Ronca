ALTER TABLE veiculos DROP CONSTRAINT IF EXISTS veiculos_ano_check;

ALTER TABLE veiculos
    ALTER COLUMN ano TYPE VARCHAR(4) USING ano::text;

ALTER TABLE veiculos
    ADD CONSTRAINT veiculos_ano_check
    CHECK (ano COLLATE "C" ~ '^[0-9]{4}$' AND ano COLLATE "C" BETWEEN '1886' AND '2200');
