CREATE TABLE atividades_produtos (
    owner_id BIGINT NOT NULL,
    atividade_id BIGINT NOT NULL,
    produto_id BIGINT NOT NULL,
    quantidade NUMERIC(16,4) NOT NULL CHECK (quantidade > 0),
    PRIMARY KEY (atividade_id, produto_id),
    FOREIGN KEY (owner_id, atividade_id) REFERENCES atividades(owner_id, id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id, produto_id) REFERENCES produtos(owner_id, id)
);

CREATE INDEX ix_atividades_produtos_produto ON atividades_produtos (produto_id);

CREATE VIEW atividades_produtos_saldos AS
SELECT saldo.*, GREATEST(saldo.quantidade - saldo.quantidade_baixada, 0) AS quantidade_pendente
FROM (
    SELECT uso.*, COALESCE((
    SELECT SUM(m.quantidade)
    FROM movimentacoes_estoque m
    WHERE m.owner_id = uso.owner_id AND m.atividade_id = uso.atividade_id AND m.produto_id = uso.produto_id
      AND m.tipo = 'CONSUMO' AND m.excluido_em IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM movimentacoes_estoque e
          WHERE e.origem_id = m.id AND e.excluido_em IS NULL
      )
    ), 0) AS quantidade_baixada
    FROM atividades_produtos uso
) saldo;
