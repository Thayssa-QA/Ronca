ALTER TABLE atividades ALTER COLUMN descricao TYPE TEXT;
ALTER TABLE atividades ADD COLUMN mao_obra_propria BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE despesas ADD COLUMN destinacao VARCHAR(255) NOT NULL DEFAULT 'DIRETA'
    CHECK (destinacao IN ('DIRETA', 'ESTOQUE'));
UPDATE despesas d SET destinacao = 'ESTOQUE'
WHERE EXISTS (SELECT 1 FROM movimentacoes_estoque m WHERE m.despesa_id = d.id);
