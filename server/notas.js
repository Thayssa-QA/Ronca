import { createHash } from 'node:crypto';
import { banco, tabela } from './banco.js';
import { movimentarEmTransacao } from './estoque.js';
import { bloquear, salvarEmTransacao, validarDecimal } from './registros.js';
import { conflito, dataValida, dinheiro, ErroApi, invalido } from './regras.js';

const tipos = new Set(['ferramentas', 'pecas', 'produtos']);

function prepararItem(item) {
  if (!item || !tipos.has(item.tipo)) invalido('Selecione o tipo do item.');
  const quantidade = validarDecimal('quantidade', item.quantidade, item.tipo === 'ferramentas' ? 0 : 4);
  if (quantidade.lte(0)) invalido('Informe uma quantidade maior que zero.');
  const valorUnitario = validarDecimal('valor unitário', item.valorUnitario, 2).toFixed(2);
  const data = dataValida(item.dataCompra, 'Data de compra');
  const campos = { nome: item.nome ?? null, marca: item.marca ?? null, categoriaId: item.categoriaId ?? null };

  if (item.tipo === 'ferramentas') {
    return { tipo: item.tipo, campos: { ...campos, dataAquisicao: data, quantidade: quantidade.toNumber(),
      valorAquisicao: valorUnitario } };
  }
  if (item.tipo === 'pecas') {
    return { tipo: item.tipo, campos: { ...campos, projetoId: item.projetoId ?? null, codigo: item.codigo ?? null,
      dataCompra: data, quantidadeCompra: quantidade.toString(), valorCompra: valorUnitario } };
  }
  const quantidadePorUnidade = item.quantidadePorUnidade;
  return { tipo: item.tipo, campos: { ...campos, unidade: item.unidade ?? null, dataCompra: data,
    ...(quantidadePorUnidade == null || quantidadePorUnidade === '' ? {} : { quantidadePorUnidade }) },
    entrada: { tipo: 'ENTRADA', data, quantidade: quantidade.toString(), valorUnitario } };
}

const hashImportacao = (dados) => createHash('sha256').update(JSON.stringify(dados)).digest('hex');

function hashAnterior(dados) {
  // Repetições de importações antigas usavam o total das ferramentas no hash.
  return hashImportacao(dados.map((item) => item.tipo === 'ferramentas'
    ? { ...item, campos: { ...item.campos, valorAquisicao: dinheiro(item.campos.quantidade, item.campos.valorAquisicao) } }
    : item));
}

async function comNumeroItem(indice, executar) {
  try { return await executar(); }
  catch (erro) {
    if (erro instanceof ErroApi) throw new ErroApi(erro.status, `Item ${indice + 1}. ${erro.message}`);
    throw erro;
  }
}

export async function importarNota(owner, { itens }, chave) {
  if (typeof chave !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(chave)) {
    invalido('Chave de importação inválida.');
  }
  if (!Array.isArray(itens) || !itens.length || itens.length > 50) invalido('Selecione de 1 a 50 itens por importação.');
  const dados = await Promise.all(itens.map((item, i) => comNumeroItem(i, () => prepararItem(item))));
  const hash = hashImportacao({ itens: dados });

  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const tabelaNotas = tabela(tx, 'importacoes_notas');
    const [anterior] = await tx`SELECT hash_operacao, registros FROM ${tabelaNotas}
      WHERE owner_id = ${owner} AND chave_operacao = ${chave}`;
    if (anterior) {
      if (anterior.hash_operacao !== hash && anterior.hash_operacao !== hashAnterior(dados)) {
        conflito('A chave de importação já foi usada com outros dados.');
      }
      return { registros: anterior.registros };
    }

    const registros = [];
    for (const [i, { tipo, campos, entrada }] of dados.entries()) {
      const registro = await comNumeroItem(i, async () => {
        const { id } = await salvarEmTransacao(tx, tipo, owner, null, campos);
        if (entrada) await movimentarEmTransacao(tx, owner, { ...entrada, produtoId: id });
        return { tipo, id };
      });
      registros.push(registro);
    }
    await tx`INSERT INTO ${tabelaNotas} (owner_id, chave_operacao, hash_operacao, registros)
      VALUES (${owner}, ${chave}, ${hash}, ${tx.json(registros)})`;
    return { registros };
  });
}
