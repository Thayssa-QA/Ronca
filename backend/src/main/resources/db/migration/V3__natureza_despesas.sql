ALTER TABLE categorias_despesas ADD COLUMN natureza VARCHAR(255) NOT NULL DEFAULT 'OUTRAS'
    CHECK (natureza IN ('PECAS', 'MATERIAIS', 'FERRAMENTAS', 'MAO_DE_OBRA', 'OUTRAS'));

UPDATE categorias_despesas SET natureza = CASE
    WHEN lower(nome) = 'peças' THEN 'PECAS'
    WHEN lower(nome) = 'materiais' THEN 'MATERIAIS'
    WHEN lower(nome) IN ('ferramentas', 'equipamentos', 'manutenção de equipamentos') THEN 'FERRAMENTAS'
    WHEN lower(nome) = 'mão de obra' THEN 'MAO_DE_OBRA'
    ELSE 'OUTRAS'
END;
