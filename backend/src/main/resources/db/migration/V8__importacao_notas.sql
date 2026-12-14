ALTER TABLE pecas
    ADD COLUMN marca VARCHAR(255),
    ADD COLUMN data_compra DATE,
    ADD COLUMN quantidade_compra NUMERIC(16,4) CHECK (quantidade_compra > 0),
    ADD COLUMN valor_compra NUMERIC(16,2) CHECK (valor_compra >= 0);

CREATE TABLE importacoes_notas (
    owner_id BIGINT NOT NULL REFERENCES usuarios(id),
    chave_operacao UUID NOT NULL,
    hash_operacao VARCHAR(64) NOT NULL,
    registros JSONB NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, chave_operacao)
);

ALTER TABLE importacoes_notas ENABLE ROW LEVEL SECURITY;
