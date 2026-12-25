import { banco, paraJson, tabela } from './banco.js';
import { bloquear, obter } from './registros.js';
import { ausente, conflito, hoje, id, invalido } from './regras.js';

export async function listarTrabalhos(owner, filtros) {
  const pagina = Number(filtros.pagina ?? 0);
  const tamanho = Number(filtros.tamanho ?? 12);
  if (!Number.isInteger(pagina) || pagina < 0 || !Number.isInteger(tamanho) || tamanho < 1 || tamanho > 100 ||
    pagina * tamanho > 2147483647) invalido('Paginação inválida.');
  return banco().begin('isolation level repeatable read read only', async (tx) => {
    const vista = tabela(tx, 'trabalhos_com_fotos');
    let condicao = tx`owner_id = ${owner}`;
    if (filtros.pecaId) condicao = tx`${condicao} AND peca_id = ${id(filtros.pecaId)}`;
    if (filtros.emAndamento === 'true') condicao = tx`${condicao} AND finalizado_em IS NULL`;
    if (filtros.emAndamento === 'false') condicao = tx`${condicao} AND finalizado_em IS NOT NULL`;
    const itens = await tx`SELECT * FROM ${vista} WHERE ${condicao} ORDER BY id DESC LIMIT ${tamanho} OFFSET ${pagina * tamanho}`;
    const [{ total }] = await tx`SELECT count(*) AS total FROM ${vista} WHERE ${condicao}`;
    return { itens: itens.map(({ owner_id, ...item }) => paraJson(item)), pagina, tamanho, total };
  });
}

export async function calendarioTrabalhos(owner, ano) {
  const hojeLocal = hoje();
  const anoAtual = hojeLocal.slice(0, 4);
  if (ano != null && (!/^\d{4}$/.test(ano) || ano === '0000' || ano > anoAtual)) invalido('Ano inválido.');

  const fim = ano && ano < anoAtual ? `${ano}-12-31` : hojeLocal;
  const primeiroDia = new Date(hojeLocal + 'T00:00:00Z');
  primeiroDia.setUTCDate(primeiroDia.getUTCDate() - 364);
  const inicio = ano ? `${ano}-01-01` : primeiroDia.toISOString().slice(0, 10);
  const sql = banco();
  const trabalhos = tabela(sql, 'trabalhos');
  const atividades = tabela(sql, 'atividades');
  const [{ primeiroAno, dias }] = await sql`
    WITH contagens AS (
      SELECT (iniciado_em AT TIME ZONE 'America/Recife')::date AS data, count(*) AS trabalhos, 0 AS diario
      FROM ${trabalhos}
      WHERE owner_id = ${owner}
        AND iniciado_em >= (${inicio}::date::timestamp AT TIME ZONE 'America/Recife')
        AND iniciado_em < ((${fim}::date + 1)::timestamp AT TIME ZONE 'America/Recife')
      GROUP BY 1
      UNION ALL
      SELECT data, 0, count(*)
      FROM ${atividades}
      WHERE owner_id = ${owner} AND excluido_em IS NULL AND data BETWEEN ${inicio}::date AND ${fim}::date
      GROUP BY data
    ), dias AS (
      SELECT data, sum(trabalhos) AS trabalhos, sum(diario) AS diario FROM contagens GROUP BY data
    )
    SELECT EXTRACT(YEAR FROM LEAST(
      (SELECT min(iniciado_em) FROM ${trabalhos} WHERE owner_id = ${owner}) AT TIME ZONE 'America/Recife',
      (SELECT min(data) FROM ${atividades} WHERE owner_id = ${owner} AND excluido_em IS NULL),
      ${hojeLocal}::date
    ))::int AS "primeiroAno",
    COALESCE(json_agg(dias ORDER BY data), '[]'::json) AS dias
    FROM dias`;
  return { inicio, fim, anoAtual: Number(anoAtual), primeiroAno, dias };
}

async function validarFoto(tx, owner, fotoId, peca, fase) {
  if (!fotoId) return;
  const foto = await obter(tx, 'anexos', owner, fotoId);
  if (foto.pecaId !== peca || foto.fase !== fase || !foto.tipo.startsWith('image/')) {
    invalido('Selecione uma foto desta peça na fase correspondente.');
  }
}

async function apresentar(tx, owner, trabalho) {
  const [{ owner_id, ...item }] = await tx`SELECT * FROM ${tabela(tx, 'trabalhos_com_fotos')} WHERE owner_id = ${owner} AND id = ${trabalho}`;
  return paraJson(item);
}

function horarioInformado(valor) {
  if (valor == null) return null;
  const data = new Date(typeof valor === 'string' ? valor : NaN);
  if (!Number.isFinite(data.valueOf()) || data.toISOString() !== valor || !/^\d{4}-/.test(valor) || valor.startsWith('0000')) {
    invalido('Horário do trabalho inválido.');
  }
  return data;
}

export async function iniciarTrabalho(owner, corpo) {
  const pecaId = id(corpo.pecaId, 'Peça');
  const antesId = corpo.antesId == null ? null : id(corpo.antesId, 'Foto');
  const descricao = corpo.descricao ?? '';
  const chave = corpo.chave;
  const iniciadoEm = horarioInformado(corpo.iniciadoEm);
  if (typeof descricao !== 'string' || descricao.length > 255) invalido('Descreva o trabalho em até 255 caracteres.');
  if (typeof chave !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(chave)) invalido('Identificador do trabalho inválido.');
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const tab = tabela(tx, 'trabalhos');
    const [anterior] = await tx`SELECT id, peca_id, antes_id, descricao, iniciado_em FROM ${tab} WHERE owner_id = ${owner} AND chave = ${chave}`;
    const texto = descricao.trim() || null;
    if (anterior) {
      if (anterior.peca_id !== pecaId || anterior.antes_id !== antesId || anterior.descricao !== texto) conflito('O registro de início já foi usado.');
      if (iniciadoEm && +anterior.iniciado_em !== +iniciadoEm) conflito('O horário do início já foi registrado.');
      return apresentar(tx, owner, anterior.id);
    }
    await obter(tx, 'pecas', owner, pecaId);
    const [aberto] = await tx`SELECT id FROM ${tab} WHERE owner_id = ${owner} AND peca_id = ${pecaId} AND finalizado_em IS NULL`;
    if (aberto) conflito('Já há um trabalho em andamento nesta peça.');
    await validarFoto(tx, owner, antesId, pecaId, 'ANTES');
    const [registro] = await tx`INSERT INTO ${tab} (owner_id, peca_id, antes_id, descricao, chave, iniciado_em)
      VALUES (${owner}, ${pecaId}, ${antesId}, ${texto}, ${chave}, COALESCE(${iniciadoEm}::timestamptz, now())) RETURNING id`;
    return apresentar(tx, owner, registro.id);
  });
}

export async function finalizarTrabalho(owner, trabalhoId, corpo) {
  const depoisId = corpo.depoisId == null ? null : id(corpo.depoisId, 'Foto');
  const finalizadoEm = horarioInformado(corpo.finalizadoEm);
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const tab = tabela(tx, 'trabalhos');
    const [trabalho] = await tx`SELECT * FROM ${tab} WHERE owner_id = ${owner} AND id = ${trabalhoId}`;
    if (!trabalho) ausente();
    if (trabalho.finalizado_em) {
      if (trabalho.depois_id !== depoisId) conflito('Este trabalho já foi finalizado.');
      if (finalizadoEm && +trabalho.finalizado_em !== +finalizadoEm) conflito('O horário do fim já foi registrado.');
      return apresentar(tx, owner, trabalhoId);
    }
    if (finalizadoEm && finalizadoEm < trabalho.iniciado_em) invalido('O fim deve ser posterior ou igual ao início.');
    await validarFoto(tx, owner, depoisId, trabalho.peca_id, 'DEPOIS');
    await tx`UPDATE ${tab} SET finalizado_em = COALESCE(${finalizadoEm}::timestamptz, GREATEST(iniciado_em, clock_timestamp())),
      depois_id = ${depoisId} WHERE id = ${trabalhoId}`;
    return apresentar(tx, owner, trabalhoId);
  });
}
