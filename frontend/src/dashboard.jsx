import React, { useMemo, useState } from 'react';
import {
  Activity, ArrowUpRight, CarFront, ChartNoAxesColumnIncreasing, CircleDollarSign,
  ClipboardCheck, Clock3, Filter, Gauge, PackageCheck, Plus, Wrench
} from 'lucide-react';
import { dataBr, horas, hoje, moeda, numero, porcento, query, tituloMes } from './api.js';
import { CampoData } from './campo-data.jsx';
import { Carregando, Cabecalho, Cartao, Etiqueta, Falha, Selecao, Vazio, opcoesRegistro, useArquivo, useDados, useListas } from './ui.jsx';
import { Calendario, Gantt } from './planejamento.jsx';
import { rotulo as rotulosStatus } from './modelos.js';

const paleta = ['#fb832f', '#edb257', '#db6b4b', '#6698a9', '#9d86bc', '#768192', '#579986', '#b87571'];

function dataDeslocada(dias) {
  const data = new Date(hoje() + 'T12:00:00Z');
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

export function FiltrosPainel({ filtros, aoMudar, recolhivel = true }) {
  const [avancado, setAvancado] = useState(!recolhivel || Object.keys(filtros).some((c) => !['projetoId', 'de', 'ate'].includes(c)));
  const [periodo, setPeriodo] = useState(filtros.de || filtros.ate ? 'personalizado' : '');
  const { listas, erro } = useListas(['projetos', 'veiculos', 'categorias-pecas', 'categorias-despesas', 'pecas', 'tipos-servicos']);
  const itens = (rota) => (listas[rota] || []).filter((item) =>
    (!filtros.projetoId || !item.projetoId || String(item.projetoId) === filtros.projetoId)
    && (rota !== 'projetos' || !filtros.veiculoId || String(item.veiculoId) === filtros.veiculoId)
    && (rota !== 'pecas' || !filtros.categoriaId || String(item.categoriaId) === filtros.categoriaId));
  const mudar = (chave, v) => {
    const proximo = { ...filtros, [chave]: v };
    if (chave === 'veiculoId') { proximo.projetoId = ''; proximo.pecaId = ''; }
    if (chave === 'projetoId' || chave === 'categoriaId') proximo.pecaId = '';
    aoMudar(proximo);
  };
  const selecao = (chave, label, rota, vazio) => <Selecao key={chave} label={label} valor={filtros[chave]}
    aoMudar={(v) => mudar(chave, v)} vazio={vazio} opcoes={opcoesRegistro(rota, itens(rota))} />;
  return <section className="filtros-painel" aria-label="Filtros dos indicadores">
    <div className="filtros-linha">
      {selecao('projetoId', 'Projeto', 'projetos', 'Todos os projetos')}
      <Selecao label="Período" valor={periodo} aoMudar={(v) => {
        setPeriodo(v);
        aoMudar({ ...filtros, de: v && v !== 'personalizado' ? dataDeslocada(-Number(v) + 1) : '', ate: v && v !== 'personalizado' ? hoje() : '' });
      }} vazio="Todos os períodos" opcoes={[
        { id: '30', nome: 'Últimos 30 dias' }, { id: '90', nome: 'Últimos 90 dias' },
        { id: '180', nome: 'Últimos 180 dias' }, { id: 'personalizado', nome: 'Personalizar período' },
      ]} />
      {periodo === 'personalizado' && [['de', 'De'], ['ate', 'Até']].map(([chave, label]) =>
        <CampoData key={chave} label={label} valor={filtros[chave]} aoMudar={(v) => mudar(chave, v)} />)}
      {recolhivel && <button className={`botao ${avancado ? 'selecionado' : ''}`} type="button" aria-expanded={avancado}
        onClick={() => setAvancado(!avancado)}><Filter size={16} />Mais filtros</button>}
      {Object.values(filtros).some(Boolean) && <button className="botao simples" type="button" onClick={() => { setPeriodo(''); aoMudar({}); }}>
        Limpar filtros</button>}
    </div>
    {avancado && <div className="filtros-linha filtros-avancados">
      {selecao('veiculoId', 'Veículo', 'veiculos', 'Todos os veículos')}
      {selecao('categoriaId', 'Categoria de peça', 'categorias-pecas', 'Todas')}
      {selecao('categoriaDespesaId', 'Categoria financeira', 'categorias-despesas', 'Todas')}
      {selecao('pecaId', 'Peça', 'pecas', 'Todas as peças')}
      {selecao('tipoServicoId', 'Tipo de serviço', 'tipos-servicos', 'Todos os serviços')}
    </div>}
    <Falha mensagem={erro} />
  </section>;
}

function Metrica({ icone: Icone, label, valor, detalhe, cor = '', children }) {
  return <section className="metrica cartao">
    <div className="metrica-cab"><span className={`metrica-icone ${cor}`}><Icone size={18} /></span><span>{label}</span></div>
    <strong>{valor}</strong>
    {children || <span className="metrica-detalhe">{detalhe}</span>}
  </section>;
}

function ProjetoDestaque({ projeto, ativos }) {
  const foto = useArquivo(projeto?.fotoId);
  if (!projeto) return <section className="destaque sem-foto">
    <div className="destaque-texto"><CarFront size={23} /><h2>Cadastre sua primeira restauração</h2><p>Crie um veículo e associe a ele um projeto.</p>
      <a className="botao primario" href="#/veiculos?novo=1"><Plus size={17} />Cadastrar veículo</a></div>
  </section>;
  return <section className={`destaque ${foto ? 'com-foto' : 'sem-foto'}`}>
    {foto && <img className="destaque-foto" src={foto} alt={projeto.veiculo} />}
    <div className="destaque-texto">
      <div className="destaque-meta"><span className="destaque-icone"><CarFront size={19} /></span>
        <span>{ativos > 1 ? 'Projeto em destaque' : 'Projeto selecionado'}</span><Etiqueta valor={projeto.status} /></div>
      <h2>{projeto.nome}</h2>
      <p>{projeto.veiculo}{projeto.previsao && <> <span aria-hidden>·</span> Previsão {dataBr(projeto.previsao)}</>}</p>
      <div className="destaque-rodape">
        <div className="destaque-progresso"><div><span>Progresso da restauração</span><strong>{porcento(projeto.progresso)}</strong></div>
          <progress value={projeto.progresso} max="100" aria-label="Progresso da restauração" /></div>
        <a href={`#/projetos?registro=${projeto.id}`} className="botao destaque-botao">Ver projeto <ArrowUpRight size={16} /></a>
      </div>
    </div>
  </section>;
}

export function Dashboard({ parametros, revisao }) {
  const [filtros, setFiltros] = useState(parametros);
  const [modoHoras, setModoHoras] = useState('semana');
  const [modoCustos, setModoCustos] = useState('caixa');
  const { dados, carregando, erro } = useDados('/dashboard' + query(filtros), revisao);
  const r = dados?.resumo;
  const destaque = dados?.projetos.find((p) => p.fotoId && p.status === 'EM_ANDAMENTO')
    || dados?.projetos.find((p) => p.status === 'EM_ANDAMENTO') || dados?.projetos[0];
  return <div className="dashboard">
    <Cabecalho titulo="Visão geral da oficina" descricao="Acompanhe o progresso, as horas de trabalho e o orçamento das restaurações.">
      <a href={`#/atividades${query({ projetoId: filtros.projetoId, novo: 1 })}`} className="botao primario"><Plus size={19} />Nova atividade</a>
    </Cabecalho>
    <FiltrosPainel filtros={filtros} aoMudar={setFiltros} />
    <Falha mensagem={erro} />
    {carregando && <Carregando texto="Consultando indicadores…" />}
    {r && <>
      <ProjetoDestaque projeto={destaque} ativos={dados.ativos} />
      <div className="grade-metricas">
        <Metrica icone={CircleDollarSign} label="Gastos totais" valor={moeda(r.gastosTotais)} detalhe={`${moeda(r.desembolso)} em despesas pagas no Financeiro`} />
        <Metrica icone={Clock3} label="Tempo de oficina" valor={horas(r.minutos)} detalhe={`${numero(r.diasTrabalhados)} dias trabalhados`} cor="azul" />
        <Metrica icone={PackageCheck} label="Peças finalizadas" valor={numero(r.finalizadas)} detalhe={`${numero(r.pendentes)} peças pendentes`} cor="verde" />
        <Metrica icone={Gauge} label="Progresso geral" valor={porcento(r.progresso)} cor="roxo">
          <progress value={r.progresso} max="100" aria-label="Progresso geral" />
        </Metrica>
      </div>
      <div className="grade-dashboard principal">
        <Cartao titulo="Evolução dos gastos" descricao="Valores por mês" acao={<div className="segmento">
          <button type="button" aria-pressed={modoCustos === 'caixa'} onClick={() => setModoCustos('caixa')}>Caixa</button>
          <button type="button" aria-pressed={modoCustos === 'custo'} onClick={() => setModoCustos('custo')}>Custo do projeto</button>
        </div>}>
          <Barras itens={dados.gastos.slice(-12).map((g) => ({ nome: tituloMes(g.mes), detalhe: g.mes, valor: modoCustos === 'caixa' ? g.desembolso : g.consumido }))}
            formato={moeda} abreviar={abreviarMoeda} />
        </Cartao>
        <Cartao titulo="Despesas por categoria" descricao="Composição dos pagamentos">
          <Rosca itens={dados.gastosCategoria} formato={moeda} />
        </Cartao>
      </div>
      <div className="grade-dashboard principal">
        <Cartao titulo="Projetos" acao={<a href="#/projetos" className="botao simples">Ver projetos <ArrowUpRight size={16} /></a>}>
          {!dados.projetos.length ? <Vazio titulo="Nenhum projeto encontrado" /> : <div className="projetos-resumo">
            {dados.projetos.map((p) => <a className="projeto-linha" href={`#/projetos?registro=${p.id}`} key={p.id}>
              <span className="projeto-icone"><CarFront size={19} /></span>
              <span className="projeto-texto"><strong>{p.nome}</strong><small>{p.finalizadas} de {p.totalPecas} peças finalizadas</small></span>
              <span className="projeto-barra"><progress value={p.progresso} max="100" aria-label="Progresso" /><strong>{porcento(p.progresso)}</strong></span>
              <Etiqueta valor={p.status} />
            </a>)}
          </div>}
        </Cartao>
        <Cartao titulo="Atividades recentes" acao={<a href={`#/atividades${query({ projetoId: filtros.projetoId })}`} className="botao simples">Abrir diário <ArrowUpRight size={16} /></a>}>
          {!dados.recentes.length ? <Vazio titulo="Nenhuma atividade no período" /> : <div className="recentes">
            {dados.recentes.slice(0, 4).map((a) => <a href={`#/atividades?registro=${a.id}`} key={a.id}>
              <span className="recente-icone"><Wrench size={16} /></span><span><strong>{a.descricao}</strong><small>{a.projeto} · {dataBr(a.data)}</small></span>
              <span className="recente-horas">{horas(a.minutos)}</span>
            </a>)}
          </div>}
        </Cartao>
      </div>
      <div className="grade-dashboard">
        <Cartao titulo="Orçamento previsto × desembolso" descricao={`${porcento(r.orcamentoUsado)} do orçamento utilizado`}>
          <Ranking itens={[{ nome: 'Orçamento previsto', valor: r.orcamento }, { nome: 'Desembolso', valor: r.desembolso },
          { nome: 'Custo do projeto', valor: r.custoProjeto }, { nome: 'Projeção de custo final', valor: r.projecao }]} formato={moeda} />
          <Indicadores itens={[
            ['Saldo do orçamento', moeda(r.saldo)], ['Despesas previstas', moeda(r.previsto)], ['A pagar', moeda(r.pendente)],
            ['Compras de produtos para o estoque', moeda(r.comprasProdutos)], ['Compras de ferramentas próprias', moeda(r.comprasFerramentas)],
            ['Compras de materiais pagas', moeda(r.gastosMateriais)], ['Materiais consumidos', moeda(r.materiais)], ['Ferramentas e equipamentos pagos', moeda(r.ferramentas)],
            ['Mão de obra total', moeda(r.maoObra)], ['Mão de obra própria estimada', moeda(r.maoObraEstimada)], ['Custo médio por hora', moeda(r.custoHora)],
          ]} />
        </Cartao>
        <Cartao titulo="Horas trabalhadas" acao={<div className="segmento">
          <button type="button" aria-pressed={modoHoras === 'semana'} onClick={() => setModoHoras('semana')}>Semanas</button>
          <button type="button" aria-pressed={modoHoras === 'mes'} onClick={() => setModoHoras('mes')}>Meses</button>
        </div>}>
          <Barras itens={(modoHoras === 'mes' ? dados.horasMes : dados.horasSemana).slice(-12).map((v) =>
            ({ nome: modoHoras === 'mes' ? tituloMes(v.nome) : dataBr(v.nome).slice(0, 5), detalhe: v.nome, valor: v.valor }))}
            formato={horas} abreviar={(m) => `${Math.round(m / 60)}h`} />
          <Indicadores itens={[
            ['Média por dia', horas(r.mediaMinutosDia)], ['Peças que precisam de ajustes', numero(r.ajustes)],
            ['Tarefas atrasadas', numero(r.atrasadas)], ['Tempo desde o início', `${numero(r.diasDecorridos)} dias`],
            ['Previsão de finalização', dataBr(r.previsao)],
          ]} />
        </Cartao>
        <Cartao titulo="Evolução da restauração" descricao="Avanço das etapas ponderado por peso e complexidade">
          <Barras itens={dados.evolucao.slice(-12).map((v) => ({ nome: tituloMes(v.nome), detalhe: v.nome, valor: v.valor }))}
            formato={porcento} abreviar={(v) => `${Math.round(v)}%`} maximo={100} />
        </Cartao>
        <Cartao titulo="Peças por status"><Rosca itens={dados.pecasStatus} formato={numero} rotular /></Cartao>
        <Cartao titulo="Peças com maior custo"><Ranking itens={dados.gastosPeca} formato={moeda} /></Cartao>
        <Cartao titulo="Atividades mais longas"><Ranking itens={dados.atividadesLongas} formato={horas} /></Cartao>
        <Cartao titulo="Horas por peça"><Ranking itens={dados.horasPeca} formato={horas} /></Cartao>
        <Cartao titulo="Horas por categoria de peça"><Ranking itens={dados.horasCategoria} formato={horas} /></Cartao>
      </div>
      <div className="grade-dashboard principal planejamento-dashboard">
        <Cartao titulo="Intensidade da oficina" descricao="Atividades realizadas e serviços planejados">
          <Calendario dias={dados.calendario} tarefas={dados.cronograma} projetoId={filtros.projetoId} />
        </Cartao>
        <Cartao titulo="Cronograma" descricao="Prazos, etapas e pendências" acao={<a href={`#/planejamento${query({ projetoId: filtros.projetoId, visao: 'gantt' })}`}
          className="botao simples">Ver cronograma <ArrowUpRight size={16} /></a>}>
          <Gantt tarefas={dados.cronograma.slice(0, 6)} />
        </Cartao>
      </div>
    </>}
  </div>;
}

function Indicadores({ itens }) {
  return <dl className="indicadores">{itens.map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd>{valor}</dd></div>)}</dl>;
}

function abreviarMoeda(v) {
  return v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : moeda(v).replace(/,00$/, '');
}

function Barras({ itens, formato, abreviar, maximo }) {
  const [foco, setFoco] = useState(null);
  if (!itens.length) return <Vazio icone={ChartNoAxesColumnIncreasing} titulo="Sem dados no período" />;
  const maior = Math.max(1, ...itens.map((v) => Number(v.valor)));
  const escala = 10 ** Math.floor(Math.log10(maior));
  const teto = maximo || Math.ceil(maior / escala) * escala;
  return <div className="grafico-barras">
    <div className="grafico-eixo" aria-hidden>{[1, .75, .5, .25, 0].map((p) => <span key={p}>{abreviar(teto * p)}</span>)}</div>
    <div className="grafico-colunas">
      {itens.map((v, i) => <div className="grafico-grupo" key={v.detalhe || i}>
        <button className="grafico-barra" type="button" aria-label={`${v.nome}: ${formato(v.valor)}`} aria-pressed={foco === i}
          style={{ '--altura': `${Math.max(v.valor ? 2 : 0, Number(v.valor) / teto * 100)}%` }}
          onClick={() => setFoco(foco === i ? null : i)}><span /></button>
        <span className="grafico-rotulo">{v.nome}</span>
        {foco === i && <output className="grafico-tooltip">{v.nome} · {formato(v.valor)}</output>}
      </div>)}
    </div>
  </div>;
}

function Rosca({ itens, formato, rotular }) {
  const [foco, setFoco] = useState('');
  const validos = itens.filter((v) => Number(v.valor) > 0);
  const somado = validos.reduce((total, v) => total + Number(v.valor), 0);
  const partes = useMemo(() => {
    let acumulado = 0;
    return validos.map((v, i) => {
      const antes = acumulado;
      acumulado += Number(v.valor) / somado * 100;
      return `${paleta[i % paleta.length]} ${antes}% ${acumulado}%`;
    });
  }, [itens, somado]);
  if (!validos.length) return <Vazio icone={Activity} titulo="Sem dados no período" />;
  const selecionado = validos.find((v) => v.nome === foco);
  const nome = (v) => rotular ? rotulosStatus(v) : v;
  return <div className="grafico-rosca">
    <div className="rosca" style={{ backgroundImage: `conic-gradient(${partes.join(', ')})` }}>
      <div><small>{selecionado ? nome(selecionado.nome) : 'Total'}</small><strong>{formato(selecionado?.valor ?? somado)}</strong></div>
    </div>
    <div className="legenda-rosca">{validos.map((v, i) => <button key={v.nome} type="button" aria-pressed={v.nome === foco}
      onClick={() => setFoco(v.nome === foco ? '' : v.nome)}>
      <span className="legenda-cor" style={{ backgroundColor: paleta[i % paleta.length] }} /><span>{nome(v.nome)}</span><strong>{formato(v.valor)}</strong>
    </button>)}</div>
  </div>;
}

function Ranking({ itens, formato }) {
  const maximo = Math.max(1, ...itens.map((v) => Number(v.valor)));
  if (!itens.length) return <Vazio icone={ClipboardCheck} titulo="Sem dados no período" />;
  return <div className="ranking">{itens.slice(0, 8).map((v, i) => <div key={v.nome}>
    <div><span>{v.nome}</span><strong>{formato(v.valor)}</strong></div>
    <progress value={v.valor} max={maximo} aria-label={v.nome} className={i % 2 ? 'alterno' : ''} />
  </div>)}</div>;
}
