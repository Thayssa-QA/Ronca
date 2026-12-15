import { banco } from './banco.js';
import { associacoes, todos } from './registros.js';
import { concluidas, custoHora, dataValida, decimal, dinheiro, hoje, id, periodo } from './regras.js';

export function filtrosPainel(params) {
  const f = {};
  for (const chave of ['projetoId', 'veiculoId', 'categoriaId', 'categoriaDespesaId', 'pecaId', 'tipoServicoId']) {
    if (params[chave]) f[chave] = id(params[chave], chave);
  }
  for (const chave of ['de', 'ate']) if (params[chave]) f[chave] = dataValida(params[chave]);
  periodo(f.de, f.ate);
  return f;
}

export function incluiData(f, data) {
  if (!data) return !f.de && !f.ate;
  return (!f.de || data >= f.de) && (!f.ate || data <= f.ate);
}

const inclui = (filtro, valor) => filtro == null || filtro === valor;
const mapa = (itens) => new Map(itens.map((item) => [item.id, item]));
const diaMs = 86400000;

function noPeriodo(f, inicio, fim) {
  if (!inicio && !fim) return !f.de && !f.ate;
  return (!f.de || (fim || inicio) >= f.de) && (!f.ate || (inicio || fim) <= f.ate);
}

export async function dadosPainel(tx, owner, f) {
  const projetos = (await todos(tx, 'projetos', owner)).filter((p) => inclui(f.projetoId, p.id) && inclui(f.veiculoId, p.veiculoId));
  const projetosMapa = mapa(projetos);
  const veiculos = mapa(await todos(tx, 'veiculos', owner));
  const restringirPecas = Boolean(f.pecaId || f.categoriaId);
  const pecasBase = (await todos(tx, 'pecas', owner)).filter((p) => projetosMapa.has(p.projetoId)
    && inclui(f.pecaId, p.id) && inclui(f.categoriaId, p.categoriaId));
  const pecasBaseMapa = mapa(pecasBase);
  const atividadesBase = (await todos(tx, 'atividades', owner)).filter((a) => projetosMapa.has(a.projetoId) && inclui(f.tipoServicoId, a.tipoServicoId));
  const etapasBase = (await todos(tx, 'etapas', owner)).filter((e) => pecasBaseMapa.has(e.pecaId) && inclui(f.tipoServicoId, e.tipoServicoId));
  const atividadePecas = await associacoes(tx, 'pecaIds', owner);
  const pecasAssociadas = new Set(etapasBase.map((e) => e.pecaId));
  for (const a of atividadesBase) for (const p of atividadePecas.get(a.id) || []) pecasAssociadas.add(p);
  const pecas = f.tipoServicoId ? pecasBase.filter((p) => pecasAssociadas.has(p.id)) : pecasBase;
  const pecasMapa = mapa(pecas);
  const atividades = atividadesBase.filter((a) => incluiData(f, a.data) &&
    (!restringirPecas || (atividadePecas.get(a.id) || []).some((p) => pecasMapa.has(p))));
  const etapas = etapasBase.filter((e) => noPeriodo(f, e.inicio, e.prazo));
  const etapasIds = new Set(etapasBase.map((e) => e.id));
  const pendencias = (await todos(tx, 'pendencias', owner)).filter((p) => projetosMapa.has(p.projetoId) && noPeriodo(f, p.inicio, p.prazo)
    && (!(restringirPecas || f.tipoServicoId) || etapasIds.has(p.etapaId)));
  const despesas = (await todos(tx, 'despesas', owner)).filter((d) => projetosMapa.has(d.projetoId) &&
    inclui(f.categoriaDespesaId, d.categoriaId) && (!restringirPecas || pecasMapa.has(d.pecaId)) &&
    (!f.tipoServicoId || pecasAssociadas.has(d.pecaId)));
  const categoriasPeca = mapa(await todos(tx, 'categorias-pecas', owner));
  const categoriasDespesa = mapa(await todos(tx, 'categorias-despesas', owner));
  const tipos = mapa(await todos(tx, 'tipos-servicos', owner));
  const produtos = mapa(await todos(tx, 'produtos', owner));
  const movimentos = await todos(tx, 'movimentacoes', owner);
  const estornados = new Set(movimentos.filter((m) => m.origemId).map((m) => m.origemId));
  const custos = new Map((await todos(tx, 'consumos', owner)).map((c) => [c.movimentoId, c.custo]));
  const atividadeMapa = mapa(atividades);
  const materiais = movimentos.filter((m) => m.tipo === 'CONSUMO' && !estornados.has(m.id) && atividadeMapa.has(m.atividadeId))
    .map((m) => ({ movimento: m, atividade: atividadeMapa.get(m.atividadeId), produto: produtos.get(m.produtoId), custo: custos.get(m.id) }));
  const anexos = await todos(tx, 'anexos', owner);
  const capas = new Map();
  for (const a of anexos) {
    if (!capas.has(a.projetoId) && a.tipo.startsWith('image/') && !a.pecaId && !a.atividadeId && !a.etapaId && !a.despesaId) capas.set(a.projetoId, a.id);
  }
  const dependencias = await associacoes(tx, 'dependenciaIds', owner);
  const historico = await todos(tx, 'historico-status', owner);
  return { projetos, projetosMapa, veiculos, pecas, pecasMapa, categoriasPeca, categoriasDespesa, tipos, etapas, etapasBase,
    dependencias, pendencias, atividades, despesas, atividadePecas, materiais, produtos, movimentos, capas, anexos, historico };
}

function somar(itens, valor) { return itens.reduce((total, item) => total.plus(valor(item) ?? 0), decimal(0)); }

function percentual(valor, total) { return decimal(total).isZero() ? 0 : Number(decimal(valor).times(100).div(total).toFixed(1)); }

export function progresso(etapas, pronta = (e) => e.status === 'CONCLUIDO') {
  return percentual(somar(etapas.filter(pronta), (e) => e.peso * e.complexidade), somar(etapas, (e) => e.peso * e.complexidade));
}

function acumular(map, chave, valor) { map.set(chave, decimal(map.get(chave)).plus(valor ?? 0)); }
const valores = (map) => [...map].map(([nome, valor]) => ({ nome, valor: Number(valor) }));
const ranking = (map) => valores(map).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));
const serie = (map) => valores(map).sort((a, b) => a.nome.localeCompare(b.nome));
const nomePeca = (p) => p.codigo?.trim() ? `${p.nome} · ${p.codigo}` : p.nome;

function ratear(d, a, valor, grupo, nome) {
  const ids = d.atividadePecas.get(a.id) || [];
  if (!ids.length) return;
  const cota = decimal(valor).div(ids.length).toDecimalPlaces(2, 1);
  const resto = decimal(valor).minus(cota.times(ids.length));
  ids.forEach((idPeca, i) => {
    const peca = d.pecasMapa.get(idPeca);
    if (peca) acumular(grupo, nome(peca), i === 0 ? cota.plus(resto) : cota);
  });
}

function deslocarMes(mes, delta) {
  const d = new Date(mes + '-01T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

function isoLocal(date) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date(date));
}

function semana(dia) {
  const d = new Date(dia + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}

export function montarPainel(d, f) {
  const agora = hoje();
  const recebidas = d.despesas.filter((x) => x.status === 'PAGA' && incluiData(f, x.dataPagamento));
  const diretas = d.despesas.filter((x) => x.destinacao !== 'ESTOQUE' && x.status !== 'PREVISTA' && incluiData(f, x.data));
  const orcamento = somar(d.projetos, (p) => p.orcamento);
  const desembolso = somar(recebidas, (x) => x.valorTotal);
  const previsto = somar(d.despesas.filter((x) => x.status === 'PREVISTA' && incluiData(f, x.data)), (x) => x.valorTotal);
  const pendente = somar(d.despesas.filter((x) => x.status === 'PENDENTE' && incluiData(f, x.data)), (x) => x.valorTotal);
  const materiais = somar(d.materiais, (m) => m.custo);
  const maoObraEstimada = somar(d.atividades, (a) => custoHora(a.minutosEfetivos, a.valorHora));
  const custoProjeto = somar(diretas, (x) => x.valorTotal).plus(materiais).plus(maoObraEstimada);
  const avancado = progresso(d.etapas);
  const calculada = avancado ? custoProjeto.times(100).div(avancado) : somar(d.pecas, (p) => p.custoEstimado);
  const projecao = calculada.gt(custoProjeto.plus(previsto)) ? calculada : custoProjeto.plus(previsto);
  const minutos = d.atividades.reduce((n, a) => n + a.minutosEfetivos, 0);
  const diasTrabalhados = new Set(d.atividades.map((a) => a.data)).size;
  const valorNatureza = (itens, natureza) => somar(itens.filter((x) => d.categoriasDespesa.get(x.categoriaId)?.natureza === natureza), (x) => x.valorTotal);
  const cronograma = [
    ...d.etapas.map((x) => tarefa(x, 'etapas', d.projetosMapa, d.dependencias.get(x.id) || [])),
    ...d.pendencias.map((x) => tarefa(x, 'pendencias', d.projetosMapa, x.etapaId ? [x.etapaId] : [])),
  ].sort((a, b) => (a.fim || '9999').localeCompare(b.fim || '9999') || a.nome.localeCompare(b.nome, 'pt-BR'));

  const gastosPorMes = new Map();
  const porCategoria = new Map();
  const porPeca = new Map();
  const horasPeca = new Map();
  const horasCategoria = new Map();
  const horasSemana = new Map();
  const horasMes = new Map();
  const atividadesLongas = new Map();
  const calendario = new Map();
  const pecasStatus = new Map();
  const mesItem = (mes) => {
    if (!gastosPorMes.has(mes)) gastosPorMes.set(mes, { mes, desembolso: decimal(0), consumido: decimal(0) });
    return gastosPorMes.get(mes);
  };
  const mensal = (dia, campo, valor) => {
    if (!dia) return;
    const mes = mesItem(dia.slice(0, 7));
    mes[campo] = mes[campo].plus(valor ?? 0);
  };
  const diaItem = (dia) => {
    if (!calendario.has(dia)) calendario.set(dia, { data: dia, minutos: 0, atividades: 0, planejadas: 0 });
    return calendario.get(dia);
  };
  for (const x of recebidas) {
    mensal(x.dataPagamento, 'desembolso', x.valorTotal);
    acumular(porCategoria, d.categoriasDespesa.get(x.categoriaId)?.nome || 'Sem categoria', x.valorTotal);
  }
  for (const x of diretas) {
    mensal(x.data, 'consumido', x.valorTotal);
    if (d.pecasMapa.has(x.pecaId)) acumular(porPeca, nomePeca(d.pecasMapa.get(x.pecaId)), x.valorTotal);
  }
  for (const m of d.materiais) {
    mensal(m.atividade.data, 'consumido', m.custo);
    ratear(d, m.atividade, m.custo, porPeca, nomePeca);
  }
  for (const a of d.atividades) {
    const custo = custoHora(a.minutosEfetivos, a.valorHora);
    mensal(a.data, 'consumido', custo);
    ratear(d, a, custo, porPeca, nomePeca);
    ratear(d, a, a.minutosEfetivos, horasPeca, nomePeca);
    ratear(d, a, a.minutosEfetivos, horasCategoria, (p) => d.categoriasPeca.get(p.categoriaId)?.nome || 'Sem categoria');
    acumular(horasMes, a.data.slice(0, 7), a.minutosEfetivos);
    acumular(horasSemana, semana(a.data), a.minutosEfetivos);
    acumular(atividadesLongas, `${a.descricao} · #${a.id}`, a.minutosEfetivos);
    const dia = diaItem(a.data);
    dia.minutos += a.minutosEfetivos;
    dia.atividades += 1;
  }
  for (const t of cronograma) if (t.fim || t.inicio) diaItem(t.fim || t.inicio).planejadas += 1;
  for (const p of d.pecas) acumular(pecasStatus, p.status, 1);
  const fimMes = (f.ate || agora).slice(0, 7);
  let mes = f.de?.slice(0, 7) || deslocarMes(fimMes, -5);
  mes = mes < deslocarMes(fimMes, -119) ? deslocarMes(fimMes, -119) : mes;
  for (; mes <= fimMes; mes = deslocarMes(mes, 1)) mesItem(mes);
  const meses = [...gastosPorMes.keys()].sort();
  const eventos = new Map();
  for (const e of [...d.historico].reverse()) {
    if (e.recurso !== 'etapas') continue;
    if (!eventos.has(e.registroId)) eventos.set(e.registroId, []);
    eventos.get(e.registroId).push(e);
  }
  const evolucao = meses.map((m) => {
    const ate = deslocarMes(m, 1) + '-01';
    const planejamento = d.etapas.filter((e) => isoLocal(e.criadoEm) < ate);
    return { nome: m, valor: progresso(planejamento, (e) =>
      (eventos.get(e.id) || []).filter((h) => isoLocal(h.criadoEm) < ate).at(-1)?.atual === 'CONCLUIDO') };
  });
  const finalizadas = d.pecas.filter((p) => concluidas.has(p.status)).length;
  const primeiroInicio = d.projetos.map((p) => p.inicio).filter(Boolean).sort()[0];
  const previsao = d.projetos.filter((p) => !['CANCELADA', 'CONCLUIDA'].includes(p.status)).map((p) => p.previsao).filter(Boolean).sort().at(-1) ?? null;
  const arredondar = (v) => Number(decimal(v).toFixed(2));
  return {
    resumo: {
      orcamento: Number(orcamento), desembolso: Number(desembolso), saldo: Number(orcamento.minus(desembolso)),
      orcamentoUsado: percentual(desembolso, orcamento), previsto: Number(previsto), pendente: Number(pendente),
      custoProjeto: Number(custoProjeto), materiais: Number(materiais), gastosMateriais: Number(valorNatureza(recebidas, 'MATERIAIS')),
      ferramentas: Number(valorNatureza(recebidas, 'FERRAMENTAS')), maoObra: Number(valorNatureza(diretas, 'MAO_DE_OBRA').plus(maoObraEstimada)),
      maoObraEstimada: Number(maoObraEstimada), custoHora: minutos ? arredondar(custoProjeto.times(60).div(minutos)) : 0,
      projecao: arredondar(projecao), minutos, diasTrabalhados, mediaMinutosDia: diasTrabalhados ? Number((minutos / diasTrabalhados).toFixed(1)) : 0,
      finalizadas, pendentes: d.pecas.length - finalizadas, ajustes: d.pecas.filter((p) => p.status === 'NECESSITA_AJUSTES').length,
      atrasadas: cronograma.filter((t) => t.fim && t.fim < agora && t.status !== 'CONCLUIDO').length,
      progresso: avancado, diasDecorridos: primeiroInicio ? Math.max(0, (Date.parse(agora) - Date.parse(primeiroInicio)) / diaMs) : 0, previsao,
    },
    gastos: meses.map((mes) => ({ mes, desembolso: Number(mesItem(mes).desembolso), consumido: Number(mesItem(mes).consumido) })),
    gastosCategoria: ranking(porCategoria), gastosPeca: ranking(porPeca), horasSemana: serie(horasSemana), horasMes: serie(horasMes),
    horasCategoria: ranking(horasCategoria), horasPeca: ranking(horasPeca), atividadesLongas: ranking(atividadesLongas), pecasStatus: ranking(pecasStatus),
    evolucao, calendario: [...calendario.values()].sort((a, b) => a.data.localeCompare(b.data)), cronograma,
    projetos: d.projetos.map((p) => {
      const veiculo = d.veiculos.get(p.veiculoId);
      const itens = d.pecas.filter((x) => x.projetoId === p.id);
      return { id: p.id, nome: p.nome, veiculo: veiculo ? `${veiculo.marca} ${veiculo.modelo} ${veiculo.ano}` : '',
        status: p.status, previsao: p.previsao, progresso: progresso(d.etapas.filter((e) => e.projetoId === p.id)),
        finalizadas: itens.filter((x) => concluidas.has(x.status)).length, totalPecas: itens.length, fotoId: d.capas.get(p.id) ?? null };
    }),
    recentes: [...d.atividades].sort((a, b) => b.data.localeCompare(a.data) || b.inicio.localeCompare(a.inicio)).slice(0, 8).map((a) => ({
      id: a.id, descricao: a.descricao, data: a.data, responsavel: a.responsavel, minutos: a.minutosEfetivos,
      projeto: d.projetosMapa.get(a.projetoId)?.nome, tipo: d.tipos.get(a.tipoServicoId)?.nome,
    })),
    ativos: d.projetos.filter((p) => p.status === 'EM_ANDAMENTO').length,
    estoqueBaixo: [...d.produtos.values()].filter((p) => decimal(p.quantidadeDisponivel).lte(p.estoqueMinimo)).length,
  };
}

function tarefa(x, tipo, projetos, dependencias) {
  return { id: x.id, tipo, nome: x.nome, projeto: projetos.get(x.projetoId)?.nome, status: x.status,
    prioridade: x.prioridade, inicio: x.inicio, fim: x.prazo, dependencias };
}

export async function painel(owner, params) {
  const f = filtrosPainel(params);
  return banco().begin('isolation level repeatable read read only', async (tx) => {
    const d = await dadosPainel(tx, owner, f);
    const resultado = montarPainel(d, f);
    const incluirComprasDaOficina = !(f.projetoId || f.veiculoId || f.pecaId || f.categoriaId || f.categoriaDespesaId || f.tipoServicoId);
    const ferramentas = incluirComprasDaOficina ? await todos(tx, 'ferramentas', owner) : [];
    const comprasFerramentas = somar(ferramentas.filter((t) => t.propriedade === 'PROPRIA' && incluiData(f, t.dataAquisicao)),
      (t) => dinheiro(t.quantidade, t.valorAquisicao));
    const despesasIds = new Set(d.despesas.map((x) => x.id));
    const entradas = d.movimentos.filter((m) => m.tipo === 'ENTRADA' && incluiData(f, m.data) &&
      (m.despesaId ? despesasIds.has(m.despesaId) : incluirComprasDaOficina));
    const valorEntrada = (m) => dinheiro(m.quantidade, m.valorUnitario);
    const comprasProdutos = somar(entradas, valorEntrada);
    const comprasProdutosSemDespesa = somar(entradas.filter((m) => !m.despesaId), valorEntrada);

    Object.assign(resultado.resumo, {
      gastosTotais: Number(decimal(resultado.resumo.desembolso).plus(comprasFerramentas).plus(comprasProdutosSemDespesa)),
      comprasFerramentas: Number(comprasFerramentas),
      comprasProdutos: Number(comprasProdutos),
    });
    return resultado;
  });
}
