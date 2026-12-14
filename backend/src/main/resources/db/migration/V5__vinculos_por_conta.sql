DO $$
DECLARE
    vinculo RECORD;
BEGIN
    FOR vinculo IN
        SELECT DISTINCT tabela
        FROM (
            SELECT con.confrelid::regclass::text AS tabela
            FROM pg_constraint con
            JOIN pg_attribute pai ON pai.attrelid = con.confrelid AND pai.attname = 'owner_id'
            JOIN pg_attribute filho ON filho.attrelid = con.conrelid AND filho.attname = 'owner_id'
            WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1
        ) AS pais
    LOOP
        EXECUTE format('ALTER TABLE %s ADD UNIQUE (owner_id, id)', vinculo.tabela);
    END LOOP;

    FOR vinculo IN
        SELECT con.conrelid::regclass::text AS filho, con.confrelid::regclass::text AS pai, campo.attname AS coluna
        FROM pg_constraint con
        JOIN pg_attribute campo ON campo.attrelid = con.conrelid AND campo.attnum = con.conkey[1]
        JOIN pg_attribute dono_pai ON dono_pai.attrelid = con.confrelid AND dono_pai.attname = 'owner_id'
        JOIN pg_attribute dono_filho ON dono_filho.attrelid = con.conrelid AND dono_filho.attname = 'owner_id'
        WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1
    LOOP
        EXECUTE format('ALTER TABLE %s ADD FOREIGN KEY (owner_id, %I) REFERENCES %s (owner_id, id)',
            vinculo.filho, vinculo.coluna, vinculo.pai);
    END LOOP;
END $$;
