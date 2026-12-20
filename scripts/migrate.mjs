import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { nomeSchema } from '../server/banco.js';

const schema = nomeSchema(process.env.RONCA_DB_SCHEMA);
const pasta = new URL('../backend/src/main/resources/db/migration/', import.meta.url);
const nomes = (await readdir(pasta)).filter((nome) => /^V\d+__.*\.sql$/.test(nome))
  .sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
const migrations = await Promise.all(nomes.map(async (nome) => {
  const versao = Number(nome.match(/^V(\d+)__/)[1]);
  const conteudo = await readFile(new URL(nome, pasta), 'utf8');
  // A migration compartilhada com Flyway foi escrita para um banco dedicado.
  // Limite sua inspeção de constraints ao schema alvo dentro do Supabase.
  const ddl = versao === 5 ? conteudo.replaceAll("WHERE con.contype = 'f'", "WHERE con.connamespace = current_schema()::regnamespace AND con.contype = 'f'") : conteudo;
  return { versao, ddl, nome, hash: createHash('sha256').update(conteudo).digest('hex') };
}));

const preparar = `
CREATE SCHEMA IF NOT EXISTS "${schema}";
SET LOCAL search_path TO "${schema}", pg_catalog;
SELECT pg_advisory_xact_lock(hashtextextended('ronca:migrations:${schema}', 0));
CREATE TABLE IF NOT EXISTS versoes_schema (
    versao INTEGER PRIMARY KEY, arquivo TEXT NOT NULL, hash TEXT NOT NULL, aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

function bloco({ versao, ddl, hash, nome }) {
  return `
DO $ronca_migration$
BEGIN
    IF EXISTS (SELECT FROM versoes_schema WHERE versao = ${versao} AND hash <> '${hash}') THEN
        RAISE EXCEPTION 'Migration % modificada depois de aplicada.', ${versao};
    END IF;
    IF EXISTS (SELECT FROM versoes_schema WHERE versao = ${versao}) THEN
        RETURN;
    END IF;
    IF to_regclass('flyway_schema_history') IS NOT NULL THEN
        IF EXISTS (SELECT FROM flyway_schema_history WHERE version = '${versao}' AND success) THEN
            INSERT INTO versoes_schema VALUES (${versao}, '${nome}', '${hash}');
            RETURN;
        END IF;
    END IF;
    EXECUTE $ronca_ddl$
${ddl}
$ronca_ddl$;
    INSERT INTO versoes_schema VALUES (${versao}, '${nome}', '${hash}');
END $ronca_migration$;
`;
}

const proteger = schema === 'public' ? `
DO $ronca_proteger$
DECLARE nome TEXT; papel TEXT;
BEGIN
    FOREACH nome IN ARRAY ARRAY['perfis','usuarios','fornecedores','categorias_pecas','categorias_produtos','categorias_ferramentas',
    'categorias_despesas','tipos_servicos','veiculos','projetos','pecas','etapas_restauracao','atividades','produtos','ferramentas',
    'manutencoes_ferramentas','despesas','pagamentos','pendencias','checklists','movimentacoes_estoque','consumo_produtos','anexos',
    'historico_status','auditoria','atividades_pecas','atividades_ferramentas','dependencias_etapas','versoes_schema','importacoes_notas',
    'atividades_produtos','trabalhos'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', nome);
        FOREACH papel IN ARRAY ARRAY['anon','authenticated'] LOOP
            IF EXISTS (SELECT FROM pg_roles WHERE rolname = papel) THEN
                EXECUTE format('REVOKE ALL ON public.%I FROM %I', nome, papel);
            END IF;
        END LOOP;
    END LOOP;
    FOREACH nome IN ARRAY ARRAY['atividades_produtos_saldos','trabalhos_com_fotos'] LOOP
        FOREACH papel IN ARRAY ARRAY['anon','authenticated'] LOOP
            IF EXISTS (SELECT FROM pg_roles WHERE rolname = papel) THEN
                EXECUTE format('REVOKE ALL ON public.%I FROM %I', nome, papel);
            END IF;
        END LOOP;
    END LOOP;
END $ronca_proteger$;
` : `REVOKE ALL ON SCHEMA "${schema}" FROM PUBLIC;`;

const script = ['BEGIN;', preparar, ...migrations.map(bloco), proteger, 'COMMIT;', ''].join('\n');
if (process.argv.includes('--sql')) {
  process.stdout.write(script);
} else {
  const url = process.env.RONCA_MIGRATION_URL;
  if (!url) {
    console.error('Configure RONCA_MIGRATION_URL com o endereço do Session pooler.');
    process.exitCode = 1;
  } else {
    const destino = new URL(url);
    if (destino.port === '6543') throw new Error('Para aplicar migrations, use o Session pooler (porta 5432).');
    const sql = postgres(url, { max: 1, prepare: false, ssl: destino.hostname.endsWith('.supabase.com') || destino.hostname.endsWith('.supabase.co') ? 'require' : undefined, onnotice: () => {} });
    try {
      await sql.unsafe(script).simple();
      console.log(`Migrations ${migrations.map((m) => m.versao).join(', ')} verificadas no schema ${schema}.`);
    } finally {
      await sql.end();
    }
  }
}
