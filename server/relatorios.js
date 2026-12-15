import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { banco } from './banco.js';
import { todos, associacoes } from './registros.js';
import { dadosPainel, filtrosPainel, incluiData, montarPainel } from './painel.js';
import { ausente, concluidas, custoHora, invalido } from './regras.js';

export const titulos = {
  financeiro: 'Financeiro completo', horas: 'Horas trabalhadas', materiais: 'Consumo de materiais',
  ferramentas: 'Ferramentas utilizadas', pendentes: 'Peças pendentes', restauradas: 'Peças restauradas',
  evolucao: 'Evolução do projeto', historico: 'Histórico da restauração',
};

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const quantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const dataBr = (data) => data?.split('-').reverse().join('/') || '';
const tempo = (m) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`;
const diaLocal = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date(d));
const aliases = {
  NAO_INICIADA: 'Não iniciada', CONCLUIDA: 'Concluída', CONCLUIDO: 'Concluído', SUBSTITUIDA: 'Substituída',
  NECESSITA_AJUSTES: 'Necessita de ajustes', PENDENTE_RESTAURACAO: 'Pendente de restauração', EM_RESTAURACAO: 'Em restauração',
  AGUARDANDO_AVALIACAO: 'Aguardando avaliação', AGUARDANDO_INSTALACAO: 'Aguardando instalação', EM_REVISAO: 'Em revisão', PROPRIA: 'Própria',
};
const rotulo = (s) => aliases[s] || (s ? s[0] + s.slice(1).toLowerCase().replaceAll('_', ' ') : '');
const tabela = (cabecalho, linhas) => ({ cabecalho: cabecalho.split('|'), linhas });

async function preparar(tx, tipo, owner, f, d) {
  const nomeProjeto = (r) => d.projetosMapa.get(r.projetoId)?.nome ?? '';
  switch (tipo) {
    case 'financeiro': {
      const { resumo } = montarPainel(d, f);
      const fornecedores = new Map((await todos(tx, 'fornecedores', owner)).map((r) => [r.id, r.nome]));
      const linhas = [
        ['Orçamento', resumo.orcamento], ['Saldo', resumo.saldo], ['Desembolso', resumo.desembolso], ['Custo do projeto no período', resumo.custoProjeto],
        ['Material consumido', resumo.materiais], ['Mão de obra própria estimada', resumo.maoObraEstimada], ['Pendente de pagamento', resumo.pendente],
        ['Despesas previstas', resumo.previsto],
      ].map(([titulo, valor]) => ['', '', titulo, '', '', '', '', reais.format(valor)]);
      for (const x of d.despesas) {
        if (!incluiData(f, x.data) && (!x.dataPagamento || !incluiData(f, x.dataPagamento))) continue;
        linhas.push([dataBr(x.data), nomeProjeto(x), x.descricao + (x.destinacao === 'ESTOQUE' ? ' (compra de estoque)' : ''),
          d.categoriasDespesa.get(x.categoriaId)?.nome, fornecedores.get(x.fornecedorId), rotulo(x.status),
          [dataBr(x.dataPagamento), x.formaPagamento].filter(Boolean).join(' '), reais.format(x.valorTotal)]);
      }
      return tabela('Data|Projeto|Descrição|Categoria|Fornecedor|Status|Pagamento|Valor', linhas);
    }
    case 'horas':
      return tabela('Data|Projeto|Serviço|Atividade|Responsável|Tempo efetivo|Valor/hora|Mão de obra estimada',
        d.atividades.map((a) => [dataBr(a.data), nomeProjeto(a), d.tipos.get(a.tipoServicoId)?.nome, a.descricao,
          a.responsavel, tempo(a.minutosEfetivos), reais.format(a.valorHora), reais.format(custoHora(a.minutosEfetivos, a.valorHora))]));
    case 'materiais':
      return tabela('Data|Projeto|Atividade|Material|Quantidade|Unidade|Valor unitário|Custo',
        d.materiais.map(({ movimento, atividade, produto, custo }) => [dataBr(atividade.data), nomeProjeto(atividade), atividade.descricao,
          produto?.nome, quantidade.format(movimento.quantidade),
          produto?.quantidadePorUnidade == null ? produto?.unidade : `Embalagem de ${quantidade.format(produto.quantidadePorUnidade)} ${produto.unidade}`,
          reais.format(movimento.valorUnitario), reais.format(custo)]));
    case 'ferramentas': {
      const usos = await associacoes(tx, 'ferramentaIds', owner);
      const ferramentas = new Map((await todos(tx, 'ferramentas', owner)).map((x) => [x.id, x]));
      const usadas = new Set();
      const linhas = [];
      for (const a of d.atividades) {
        for (const ferramentaId of usos.get(a.id) || []) {
          const t = ferramentas.get(ferramentaId);
          if (!t) continue;
          usadas.add(ferramentaId);
          linhas.push([dataBr(a.data), 'Uso', nomeProjeto(a), t.nome, rotulo(t.propriedade), a.descricao, '']);
        }
      }
      const filtrado = f.projetoId || f.veiculoId || f.pecaId || f.tipoServicoId || f.categoriaId;
      for (const m of await todos(tx, 'manutencoes', owner)) {
        if (!incluiData(f, m.data) || (filtrado && !usadas.has(m.ferramentaId))) continue;
        const t = ferramentas.get(m.ferramentaId);
        linhas.push([dataBr(m.data), 'Manutenção', '', t?.nome, rotulo(t?.propriedade), m.descricao, reais.format(m.custo)]);
      }
      return tabela('Data|Histórico|Projeto|Ferramenta|Propriedade|Descrição|Custo', linhas);
    }
    case 'pendentes':
    case 'restauradas': {
      const prontas = tipo === 'restauradas';
      return tabela('Projeto|Código|Peça|Categoria|Status|Prioridade|Prazo|Conclusão|Custo estimado|Custo informado',
        d.pecas.filter((p) => concluidas.has(p.status) === prontas && incluiData(f, prontas ? p.conclusao : p.previsao))
          .map((p) => [nomeProjeto(p), p.codigo, p.nome, d.categoriasPeca.get(p.categoriaId)?.nome, rotulo(p.status), rotulo(p.prioridade),
            dataBr(p.previsao), dataBr(p.conclusao), reais.format(p.custoEstimado), reais.format(p.custoRealizado)]));
    }
    case 'evolucao': {
      const resultado = montarPainel(d, f);
      return tabela('Projeto|Serviço ou indicador|Peça|Status|Previsão|Progresso|Tempo previsto|Tempo realizado', [
        ...resultado.projetos.map((p) => [p.nome, 'Progresso ponderado', '', rotulo(p.status), dataBr(p.previsao),
          quantidade.format(p.progresso) + '%', '', '']),
        ...d.etapas.map((e) => [nomeProjeto(e), e.nome, d.pecasMapa.get(e.pecaId)?.nome, rotulo(e.status),
          dataBr(e.prazo), `Peso ${e.peso} × complexidade ${e.complexidade}`, tempo(e.minutosEstimados), tempo(e.minutosRealizados)]),
      ]);
    }
    case 'historico': {
      const linhas = [
        ...d.atividades.map((a) => [a.data, nomeProjeto(a), 'Diário', a.descricao, [a.responsavel, tempo(a.minutosEfetivos), a.problemas, a.ajustes,
          a.observacoes].filter(Boolean).join(' | ')]),
        ...d.historico.filter((h) => d.projetosMapa.has(h.projetoId) && incluiData(f, diaLocal(h.criadoEm)) &&
          (!f.pecaId || (h.recurso === 'pecas' && f.pecaId === h.registroId))).map((h) =>
          [diaLocal(h.criadoEm), nomeProjeto(h), 'Mudança de status', `${h.recurso} #${h.registroId}`, `${rotulo(h.anterior)} → ${rotulo(h.atual)}`]),
        ...d.anexos.filter((a) => d.projetosMapa.has(a.projetoId) && incluiData(f, a.data) && (!f.pecaId || f.pecaId === a.pecaId))
          .map((a) => [a.data, nomeProjeto(a), 'Anexo', a.nome, rotulo(a.fase)]),
      ];
      return tabela('Data|Projeto|Tipo de registro|Descrição|Informações',
        linhas.sort((a, b) => b[0].localeCompare(a[0])).map(([data, ...resto]) => [dataBr(data), ...resto]));
    }
  }
}

function csv(relatorio) {
  const linha = (ls) => ls.map((v) => {
    let s = String(v ?? '');
    if (/^[\s\uFEFF]*[+=@-]|^[\r\n\t]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  }).join(';');
  return Buffer.from('\ufeff' + [relatorio.cabecalho, ...relatorio.linhas].map(linha).join('\r\n') + '\r\n');
}

function quebrar(texto, fonte, largura) {
  const linhas = [];
  let linha = '';
  let espaco = 0;
  for (let letra of String(texto ?? '').normalize('NFC')) {
    if (/\s/.test(letra)) letra = ' ';
    try { fonte.encodeText(letra); } catch { letra = '?'; }
    const medida = fonte.widthOfTextAtSize(letra, 8);
    if (linha && espaco + medida > largura) { linhas.push(linha); linha = ''; espaco = 0; }
    linha += letra;
    espaco += medida;
  }
  linhas.push(linha);
  return linhas;
}

async function pdf(titulo, relatorio) {
  const documento = await PDFDocument.create();
  const normal = await documento.embedFont(StandardFonts.Helvetica);
  const negrito = await documento.embedFont(StandardFonts.HelveticaBold);
  const lar = 842;
  const alt = 595;
  const margem = 32;
  const passo = 12;
  const coluna = (lar - 2 * margem) / relatorio.cabecalho.length;
  let pagina;
  let y;
  const desenharLinha = (celulas, inicio, altura, fonte) => {
    celulas.forEach((linhas, c) => linhas.slice(inicio, inicio + altura).forEach((texto, i) =>
      pagina.drawText(texto, { x: margem + c * coluna + 4, y: y - i * passo, size: 8, font: fonte })));
    y -= altura * passo + 8;
    pagina.drawLine({ start: { x: margem, y: y + 3 }, end: { x: lar - margem, y: y + 3 }, thickness: .3, color: rgb(.78, .8, .82) });
  };
  function novaPagina() {
    pagina = documento.addPage([lar, alt]);
    pagina.drawText('Ronca Oficina / ' + titulo, { x: margem, y: alt - 43, size: 17, font: negrito });
    pagina.drawText('Página ' + documento.getPageCount(), { x: lar - 100, y: 19, size: 8, font: normal });
    y = alt - 69;
    const celulas = relatorio.cabecalho.map((v) => quebrar(v, negrito, coluna - 8));
    desenharLinha(celulas, 0, Math.max(...celulas.map((v) => v.length)), negrito);
  }
  novaPagina();
  const linhas = relatorio.linhas.length ? relatorio.linhas : [['Nenhum registro no período selecionado.']];
  for (const linha of linhas) {
    const celulas = linha.map((v) => quebrar(v, normal, coluna - 8));
    const altura = Math.max(...celulas.map((v) => v.length));
    for (let inicio = 0; inicio < altura; ) {
      let espaco = Math.floor((y - margem - 12) / passo);
      if (espaco < 1 || (inicio === 0 && altura > espaco && altura <= 35)) {
        novaPagina();
        espaco = Math.floor((y - margem - 12) / passo);
      }
      const quantidade = Math.min(altura - inicio, espaco);
      desenharLinha(celulas, inicio, quantidade, normal);
      inicio += quantidade;
    }
  }
  return Buffer.from(await documento.save());
}

export async function relatorio(owner, tipo, params) {
  if (!Object.hasOwn(titulos, tipo)) ausente();
  const formato = params.formato || 'csv';
  if (!['csv', 'pdf'].includes(formato)) invalido('Selecione CSV ou PDF.');
  const f = filtrosPainel(params);
  const dados = await banco().begin('isolation level repeatable read read only', async (tx) => preparar(tx, tipo, owner, f, await dadosPainel(tx, owner, f)));
  return { buffer: formato === 'csv' ? csv(dados) : await pdf(titulos[tipo], dados),
    nome: `ronca-${tipo}.${formato}`, tipo: formato === 'csv' ? 'text/csv;charset=UTF-8' : 'application/pdf' };
}
