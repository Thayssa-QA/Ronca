import { banco, paraJson, tabela } from './banco.js';
import { bloquear, obter } from './registros.js';
import { ausente, conflito, id, invalido } from './regras.js';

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

export async function iniciarTrabalho(owner, corpo) {
  const pecaId = id(corpo.pecaId, 'Peça');
  const antesId = corpo.antesId == null ? null : id(corpo.antesId, 'Foto');
  const descricao = corpo.descricao ?? '';
  const chave = corpo.chave;
  if (typeof descricao !== 'string' || descricao.length > 255) invalido('Descreva o trabalho em até 255 caracteres.');
  if (typeof chave !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(chave)) invalido('Identificador do trabalho inválido.');
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const tab = tabela(tx, 'trabalhos');
    const [anterior] = await tx`SELECT id, peca_id, antes_id, descricao FROM ${tab} WHERE owner_id = ${owner} AND chave = ${chave}`;
    const texto = descricao.trim() || null;
    if (anterior) {
      if (anterior.peca_id !== pecaId || anterior.antes_id !== antesId || anterior.descricao !== texto) conflito('O registro de início já foi usado.');
      return apresentar(tx, owner, anterior.id);
    }
    await obter(tx, 'pecas', owner, pecaId);
    const [aberto] = await tx`SELECT id FROM ${tab} WHERE owner_id = ${owner} AND peca_id = ${pecaId} AND finalizado_em IS NULL`;
    if (aberto) conflito('Já há um trabalho em andamento nesta peça.');
    await validarFoto(tx, owner, antesId, pecaId, 'ANTES');
    const [registro] = await tx`INSERT INTO ${tab} (owner_id, peca_id, antes_id, descricao, chave)
      VALUES (${owner}, ${pecaId}, ${antesId}, ${texto}, ${chave}) RETURNING id`;
    return apresentar(tx, owner, registro.id);
  });
}

export async function finalizarTrabalho(owner, trabalhoId, corpo) {
  const depoisId = corpo.depoisId == null ? null : id(corpo.depoisId, 'Foto');
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const tab = tabela(tx, 'trabalhos');
    const [trabalho] = await tx`SELECT * FROM ${tab} WHERE owner_id = ${owner} AND id = ${trabalhoId}`;
    if (!trabalho) ausente();
    if (trabalho.finalizado_em) {
      if (trabalho.depois_id !== depoisId) conflito('Este trabalho já foi finalizado.');
      return apresentar(tx, owner, trabalhoId);
    }
    await validarFoto(tx, owner, depoisId, trabalho.peca_id, 'DEPOIS');
    await tx`UPDATE ${tab} SET finalizado_em = GREATEST(iniciado_em, clock_timestamp()), depois_id = ${depoisId} WHERE id = ${trabalhoId}`;
    return apresentar(tx, owner, trabalhoId);
  });
}
