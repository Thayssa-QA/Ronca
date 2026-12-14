ALTER TABLE movimentacoes_estoque ADD COLUMN chave_operacao VARCHAR(64);
ALTER TABLE movimentacoes_estoque ADD COLUMN hash_operacao VARCHAR(64);
ALTER TABLE movimentacoes_estoque ADD CHECK ((chave_operacao IS NULL) = (hash_operacao IS NULL));
CREATE UNIQUE INDEX ux_movimentacao_chave ON movimentacoes_estoque (owner_id, chave_operacao) WHERE chave_operacao IS NOT NULL;
