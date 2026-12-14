import React, { useState } from 'react';
import { CalendarDays, ChartGantt, ChevronLeft, ChevronRight, ClipboardList, Columns3, Plus } from 'lucide-react';
import { api, dataBr, hoje, horas, query } from './api.js';
import { fluxo, rotulo } from './modelos.js';
import { Carregando, Cartao, Etiqueta, Falha, Selecao, Vazio, opcoesRegistro, useDados, useListas } from './ui.jsx';

export function Planejamento({ parametros, revisao, atualizar, notificar }) {
  const [projetoId, setProjeto] = useState(parametros.projetoId || '');
  const [visao, setVisao] = useState(parametros.visao || 'kanban');
  const [tipo, setTipo] = useState('');
  const [erro, setErro] = useState('');
  const [gravando, setGravando] = useState('');
  const { listas, erro: erroListas } = useListas(['projetos']);
  const { dados, erro: erroDados, carregando } = useDados('/dashboard' + query({ projetoId }), revisao);
  const tarefas = (dados?.cronograma || []).filter((t) => !tipo || t.tipo === tipo);

  async function mover(t, status) {
    if (!t || t.status === status || gravando) return;
    setErro('');
    setGravando(`${t.tipo}/${t.id}`);
    try {
      const registro = await api(`/${t.tipo}/${t.id}`);
      await api(`/${t.tipo}/${t.id}`, { method: 'PATCH', body: { status, versao: registro.versao } });
      atualizar();
      notificar('Status atualizado.');
    } catch (e) { setErro(e.message); }
    finally { setGravando(''); }
  }

  return <>
    <div className="filtros-painel filtros-linha">
      <Selecao label="Projeto" valor={projetoId} aoMudar={setProjeto} vazio="Todos os projetos" opcoes={opcoesRegistro('projetos', listas.projetos)} />
      <Selecao label="Tipo de tarefa" valor={tipo} aoMudar={setTipo} vazio="Etapas e pendências" opcoes={[
        { id: 'etapas', nome: 'Etapas' }, { id: 'pendencias', nome: 'Pendências' },
      ]} />
      <div className="segmento visualizacao" aria-label="Visualização">
        {[['kanban', 'Kanban', Columns3], ['calendario', 'Calendário', CalendarDays], ['gantt', 'Gantt', ChartGantt]].map(([id, label, Icone]) =>
          <button key={id} type="button" aria-pressed={visao === id} onClick={() => setVisao(id)}><Icone size={16} />{label}</button>)}
      </div>
      <a className="botao primario" href={`#/${tipo || 'etapas'}${query({ projetoId, novo: 1 })}`}><Plus size={18} />
        {tipo === 'pendencias' ? 'Nova pendência' : 'Nova etapa'}</a>
    </div>
    <Falha mensagem={erro || erroListas || erroDados} />
    {carregando && <Carregando />}
    {dados && visao === 'kanban' && <div className="kanban" aria-label="Quadro de planejamento">
      {fluxo.map((status) => {
        const lista = tarefas.filter((t) => t.status === status);
        return <section className="kanban-coluna" key={status}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
          onDrop={(e) => {
            e.preventDefault();
            const chave = e.dataTransfer.getData('text/plain');
            mover(tarefas.find((t) => `${t.tipo}/${t.id}` === chave), status);
          }}>
          <header><h2>{rotulo(status)}</h2><span>{lista.length}</span></header>
          {lista.map((t) => <article key={`${t.tipo}/${t.id}`} draggable={!gravando} onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', `${t.tipo}/${t.id}`);
            e.dataTransfer.effectAllowed = 'move';
          }}>
            <a href={`#/${t.tipo}?registro=${t.id}`}>{t.nome}</a>
            <p>{t.projeto}</p>
            <div className="kanban-meta"><Etiqueta valor={t.prioridade} /><span>{dataBr(t.fim)}</span></div>
            <Selecao label="Mover para" valor={t.status} aoMudar={(s) => mover(t, s)} desativado={Boolean(gravando)}
              opcoes={fluxo.map((s) => ({ id: s, nome: rotulo(s) }))} />
          </article>)}
          {!lista.length && <p className="kanban-vazio">Sem tarefas</p>}
        </section>;
      })}
    </div>}
    {dados && visao === 'calendario' && <Cartao titulo="Calendário da restauração">
      <Calendario dias={dados.calendario} tarefas={tarefas} projetoId={projetoId} />
    </Cartao>}
    {dados && visao === 'gantt' && <Cartao titulo="Cronograma da restauração"><Gantt tarefas={tarefas} /></Cartao>}
  </>;
}

export function Calendario({ dias, tarefas, projetoId }) {
  const [mes, setMes] = useState(() => hoje().slice(0, 7));
  const [diaAtivo, setDiaAtivo] = useState(hoje);
  const [ano, numeroMes] = mes.split('-').map(Number);
  const inicio = new Date(Date.UTC(ano, numeroMes - 1, 1));
  const vazio = (inicio.getUTCDay() + 6) % 7;
  const total = new Date(Date.UTC(ano, numeroMes, 0)).getUTCDate();
  const marcacoes = new Map(dias.map((d) => [d.data, d]));
  const selecionado = marcacoes.get(diaAtivo);
  const planejadas = tarefas.filter((t) => (t.fim || t.inicio) === diaAtivo);
  function alterarMes(inc) {
    const novo = new Date(Date.UTC(ano, numeroMes - 1 + inc, 1)).toISOString().slice(0, 7);
    setMes(novo);
    setDiaAtivo(novo === hoje().slice(0, 7) ? hoje() : novo + '-01');
  }
  return <div className="calendario">
    <div className="calendario-cab"><strong>{inicio.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</strong>
      <div><button type="button" className="botao icone" onClick={() => alterarMes(-1)} aria-label="Mês anterior"><ChevronLeft size={17} /></button>
        <button type="button" className="botao icone" onClick={() => alterarMes(1)} aria-label="Próximo mês"><ChevronRight size={17} /></button></div>
    </div>
    <div className="calendario-grade">
      {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((dia) => <span className="calendario-semana" key={dia}>{dia}</span>)}
      {Array.from({ length: vazio }, (_, i) => <span key={`v${i}`} />)}
      {Array.from({ length: total }, (_, i) => {
        const data = `${mes}-${String(i + 1).padStart(2, '0')}`;
        const ponto = marcacoes.get(data);
        const intensidade = ponto?.minutos ? Math.min(4, Math.ceil(ponto.minutos / 120)) : 0;
        return <button key={data} type="button" className={`dia-calendario nivel-${intensidade}`} aria-pressed={data === diaAtivo}
          aria-label={`${dataBr(data)}${ponto ? `, ${horas(ponto.minutos)} registradas, ${ponto.planejadas} planejadas` : ''}`}
          onClick={() => setDiaAtivo(data)}>{i + 1}{Boolean(ponto?.planejadas) && <span className="dia-planejado" aria-hidden />}</button>;
      })}
    </div>
    <div className="calendario-dia">
      <strong>{dataBr(diaAtivo)}</strong>
      <span>{selecionado?.atividades ? `${selecionado.atividades} registradas · ${horas(selecionado.minutos)}` : 'Sem atividade registrada'}</span>
      {planejadas.map((t) => <a key={`${t.tipo}/${t.id}`} href={`#/${t.tipo}?registro=${t.id}`}>{t.nome}</a>)}
      <a href={`#/atividades${query({ projetoId, de: diaAtivo, ate: diaAtivo })}`}>Consultar diário do dia</a>
    </div>
  </div>;
}

const epoch = (iso) => Date.parse(iso + 'T12:00:00Z');
const diaMs = 86400000;

export function Gantt({ tarefas }) {
  if (!tarefas.length) return <Vazio icone={ClipboardList} titulo="Nenhuma tarefa planejada" detalhe="Cadastre etapas e pendências para compor o cronograma." />;
  const datadas = tarefas.filter((t) => t.inicio || t.fim);
  const semData = tarefas.filter((t) => !t.inicio && !t.fim);
  const inicio = Math.min(...datadas.map((t) => epoch(t.inicio || t.fim)));
  const fim = Math.max(...datadas.map((t) => epoch(t.fim || t.inicio)));
  const largura = Math.max(diaMs * 3, fim - inicio + diaMs);
  const marcadores = Array.from({ length: datadas.length ? 5 : 0 }, (_, i) => {
    const dia = new Date(inicio + largura * i / 4).toISOString().slice(0, 10);
    return dataBr(dia).slice(0, 5);
  });
  return <div className="gantt-rolagem">
    {datadas.length > 0 && <div className="gantt">
      <div className="gantt-eixo"><span>Serviço ou pendência</span><div>{marcadores.map((m, i) => <span key={i}>{m}</span>)}</div></div>
      {datadas.map((t) => {
        const esquerda = (epoch(t.inicio || t.fim) - inicio) / largura * 100;
        const amplitude = (epoch(t.fim || t.inicio) - epoch(t.inicio || t.fim) + diaMs) / largura * 100;
        return <div className="gantt-linha" key={`${t.tipo}/${t.id}`}>
          <div><a href={`#/${t.tipo}?registro=${t.id}`}>{t.nome}</a>
            {t.dependencias.length > 0 && <small>Depende de {t.dependencias.map((id, i) => <React.Fragment key={id}>
              {i > 0 && ', '}<a href={`#/etapas?registro=${id}`}>#{id}</a></React.Fragment>)}</small>}</div>
          <div className="gantt-trilha"><a href={`#/${t.tipo}?registro=${t.id}`}
            className={`gantt-barra ${t.status === 'CONCLUIDO' ? 'pronta' : ''}`}
            style={{ left: esquerda + '%', width: Math.max(amplitude, 1) + '%' }}
            title={`${t.nome}: ${dataBr(t.inicio || t.fim)} até ${dataBr(t.fim || t.inicio)}`}
            aria-label={`${t.nome}, ${dataBr(t.inicio || t.fim)} a ${dataBr(t.fim || t.inicio)}`} /></div>
        </div>;
      })}
    </div>}
    {semData.length > 0 && <div className="gantt-sem-data"><strong>Sem data definida</strong>{semData.map((t) =>
      <a key={`${t.tipo}/${t.id}`} href={`#/${t.tipo}?registro=${t.id}`}>{t.nome}</a>)}</div>}
  </div>;
}
