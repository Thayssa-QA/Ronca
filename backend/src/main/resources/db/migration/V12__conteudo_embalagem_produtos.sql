ALTER TABLE produtos
    ADD COLUMN quantidade_por_unidade NUMERIC(16,4)
    CHECK (quantidade_por_unidade > 0 AND quantidade_por_unidade <> 'NaN'::numeric);
