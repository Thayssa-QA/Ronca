import { createHash } from 'node:crypto';
import { banco, paraJson, tabela } from './banco.js';
import { auditar, atualizar, bloquear, dto, inserir, obter, porVinculo, salvarEmTransacao, validarDecimal } from './registros.js';
import { conflito, dataValida, decimal, dinheiro, hoje, id, invalido } from './regras.js';

export async function cadastrarProdutoComEstoque(owner, { estoqueInicial, ...dados }) {
  const quantidade = validarDecimal('estoque inicial', estoqueInicial, 4);
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const produto = await salvarEmTransacao(tx, 'produtos', owner, null, dados);
    if (quantidade.isZero()) return produto;
    await movimentarEmTransacao(tx, owner, { tipo: 'ENTRADA', produtoId: produto.id, quantidade: quantidade.toFixed(4),
      valorUnitario: 0, data: produto.dataCompra });
    return dto('produtos', await obter(tx, 'produtos', owner, produto.id));
  });
}

export async function movimentar(owner, pedido, chave = null, baixaDaAtividade = false) {
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    return movimentarEmTransacao(tx, owner, pedido, chave, baixaDaAtividade);
  });
}

export async function movimentarEmTransacao(tx, owner, pedido, chave = null, baixaDaAtividade = false) {
  const tipo = pedido.tipo;
  if (!['ENTRADA', 'SAIDA', 'CONSUMO'].includes(tipo)) invalido('Tipo de movimento inválido.');
  const produtoId = id(pedido.produtoId, 'Produto');
  const quantidade = validarDecimal('quantidade', pedido.quantidade, 4);
  if (quantidade.lte(0)) invalido('A quantidade deve ser maior que zero.');
  const custo = pedido.valorUnitario == null ? null : validarDecimal('valor unitário', pedido.valorUnitario, 2);
  const despesaId = pedido.despesaId == null ? null : id(pedido.despesaId, 'Despesa');
  const atividadeId = pedido.atividadeId == null ? null : id(pedido.atividadeId, 'Atividade');
  const dia = pedido.data == null ? null : dataValida(pedido.data);
  if (pedido.observacoes != null && (typeof pedido.observacoes !== 'string' || pedido.observacoes.length > 20000)) invalido('Observações inválidas.');
  if (chave && !/^[a-zA-Z0-9-]{16,64}$/.test(chave)) invalido('Chave de operação inválida.');
  if (despesaId && tipo !== 'ENTRADA') invalido('Vincule uma despesa somente à entrada de estoque.');
  if (atividadeId && tipo !== 'CONSUMO') invalido('Vincule a atividade pelo tipo Consumo.');

  const dadosOperacao = [tipo, produtoId, quantidade.toString(), custo?.toString(), despesaId, atividadeId, dia, pedido.observacoes];
  if (baixaDaAtividade) dadosOperacao.push('baixa-estoque');
  const hash = chave ? createHash('sha256').update(dadosOperacao.join('|')).digest('hex') : null;
  if (chave) {
    const [anterior] = await tx`SELECT * FROM ${tabela(tx, 'movimentacoes_estoque')} WHERE owner_id = ${owner} AND chave_operacao = ${chave}`;
    if (anterior) {
      if (anterior.hash_operacao !== hash) conflito('A chave de operação já foi usada com outros dados.');
      return dto('movimentacoes', paraJson(anterior));
    }
  }
  const produto = await obter(tx, 'produtos', owner, produtoId);
  const novo = { ownerId: owner, produtoId, quantidade: quantidade.toFixed(4), tipo, data: dia || hoje(),
    despesaId, atividadeId, observacoes: pedido.observacoes ?? null, chaveOperacao: chave, hashOperacao: hash };
  const saldo = decimal(produto.quantidadeDisponivel);
  const atual = {};
  if (tipo === 'ENTRADA') {
    if (custo == null) invalido('Informe o valor unitário da entrada.');
    novo.valorUnitario = custo.toFixed(2);
    const total = saldo.plus(quantidade);
    atual.quantidadeDisponivel = total.toFixed(4);
    atual.quantidadeAdquirida = decimal(produto.quantidadeAdquirida).plus(quantidade).toFixed(4);
    atual.valorUnitario = saldo.times(produto.valorUnitario).plus(quantidade.times(custo)).div(total).toFixed(2);
    const compraRecente = !produto.dataCompra || novo.data >= produto.dataCompra;
    if (compraRecente) atual.dataCompra = novo.data;
    if (despesaId) {
      const despesa = await obter(tx, 'despesas', owner, despesaId);
      if (despesa.status === 'PREVISTA' || !decimal(despesa.valorTotal).equals(dinheiro(quantidade, custo))) {
        invalido('Vincule uma despesa realizada ou pendente com o mesmo valor total.');
      }
      if ((await porVinculo(tx, 'movimentacoes', owner, 'despesaId', despesaId)).length) conflito('A despesa já está vinculada a uma compra de estoque.');
      if (compraRecente) atual.fornecedorId = despesa.fornecedorId;
      await atualizar(tx, 'despesas', owner, despesaId, { destinacao: 'ESTOQUE' });
    }
  } else {
    if (saldo.lt(quantidade)) conflito('Saldo de estoque insuficiente.');
    atual.quantidadeDisponivel = saldo.minus(quantidade).toFixed(4);
    novo.valorUnitario = produto.valorUnitario;
    if (tipo === 'CONSUMO') {
      if (!atividadeId) invalido('Selecione a atividade do diário.');
      const atividade = await obter(tx, 'atividades', owner, atividadeId);
      if (baixaDaAtividade) {
        const [uso] = await tx`SELECT quantidade_pendente FROM ${tabela(tx, 'atividades_produtos_saldos')}
          WHERE owner_id = ${owner} AND atividade_id = ${atividadeId} AND produto_id = ${produtoId}`;
        if (!uso || !quantidade.equals(uso.quantidade_pendente)) {
          conflito('A quantidade pendente mudou. Reabra a atividade para conferir.');
        }
      }
      novo.data = atividade.data;
    }
  }
  await atualizar(tx, 'produtos', owner, produtoId, atual);
  const movimento = await inserir(tx, 'movimentacoes', novo);
  if (tipo === 'CONSUMO') {
    await inserir(tx, 'consumos', { ownerId: owner, movimentoId: movimento.id, custo: dinheiro(quantidade, novo.valorUnitario) });
  }
  await auditar(tx, owner, tipo, 'movimentacoes', movimento.id);
  return dto('movimentacoes', movimento);
}

export async function estornar(owner, idMovimento) {
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const anterior = await obter(tx, 'movimentacoes', owner, idMovimento);
    if (anterior.tipo !== 'CONSUMO') invalido('Apenas consumos podem ser estornados.');
    const [estorno] = await porVinculo(tx, 'movimentacoes', owner, 'origemId', idMovimento);
    if (estorno) return dto('movimentacoes', estorno);
    const produto = await obter(tx, 'produtos', owner, anterior.produtoId);
    const saldo = decimal(produto.quantidadeDisponivel);
    const quantidade = decimal(anterior.quantidade);
    const total = saldo.plus(quantidade);
    await atualizar(tx, 'produtos', owner, produto.id, {
      quantidadeDisponivel: total.toFixed(4),
      valorUnitario: saldo.times(produto.valorUnitario).plus(quantidade.times(anterior.valorUnitario)).div(total).toFixed(2),
    });
    const novo = await inserir(tx, 'movimentacoes', {
      ownerId: owner, produtoId: produto.id, quantidade: anterior.quantidade, valorUnitario: anterior.valorUnitario,
      atividadeId: anterior.atividadeId, tipo: 'ESTORNO', origemId: idMovimento, data: hoje(),
    });
    await auditar(tx, owner, 'ESTORNO', 'movimentacoes', novo.id);
    return dto('movimentacoes', novo);
  });
}
