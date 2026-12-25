-- Algumas letras ocupam mais caracteres em caixa alta. Amplie apenas o
-- armazenamento para preservar registros antigos que já chegam ao limite.
DROP VIEW trabalhos_com_fotos;

ALTER TABLE pecas ALTER COLUMN nome TYPE VARCHAR, ALTER COLUMN marca TYPE VARCHAR;
ALTER TABLE ferramentas ALTER COLUMN nome TYPE VARCHAR, ALTER COLUMN marca TYPE VARCHAR;
ALTER TABLE produtos ALTER COLUMN nome TYPE VARCHAR, ALTER COLUMN marca TYPE VARCHAR;

UPDATE pecas
SET nome = upper(nome COLLATE pg_catalog."und-x-icu"), marca = upper(marca COLLATE pg_catalog."und-x-icu"),
    atualizado_em = now(), versao = versao + 1
WHERE nome IS DISTINCT FROM upper(nome COLLATE pg_catalog."und-x-icu")
   OR marca IS DISTINCT FROM upper(marca COLLATE pg_catalog."und-x-icu");

UPDATE ferramentas
SET nome = upper(nome COLLATE pg_catalog."und-x-icu"), marca = upper(marca COLLATE pg_catalog."und-x-icu"),
    atualizado_em = now(), versao = versao + 1
WHERE nome IS DISTINCT FROM upper(nome COLLATE pg_catalog."und-x-icu")
   OR marca IS DISTINCT FROM upper(marca COLLATE pg_catalog."und-x-icu");

UPDATE produtos
SET nome = upper(nome COLLATE pg_catalog."und-x-icu"), marca = upper(marca COLLATE pg_catalog."und-x-icu"),
    atualizado_em = now(), versao = versao + 1
WHERE nome IS DISTINCT FROM upper(nome COLLATE pg_catalog."und-x-icu")
   OR marca IS DISTINCT FROM upper(marca COLLATE pg_catalog."und-x-icu");

CREATE VIEW trabalhos_com_fotos AS
SELECT t.id, t.owner_id, t.peca_id, p.projeto_id, p.nome AS peca_nome, t.iniciado_em, t.finalizado_em, t.descricao,
       a.id AS antes_id, d.id AS depois_id
FROM trabalhos t
JOIN pecas p ON p.id = t.peca_id
LEFT JOIN anexos a ON a.id = t.antes_id AND a.excluido_em IS NULL
LEFT JOIN anexos d ON d.id = t.depois_id AND d.excluido_em IS NULL;
