import React, { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, ChevronRight, ClipboardList, Columns3, Edit3, Eye, FileScan, Filter, Image, List, Package,
  Plus, RotateCcw, Search, Trash2, Wrench } from 'lucide-react';
import { api, dataBr, horas, moeda, navegar, numero, query } from './api.js';
import { CampoData } from './campo-data.jsx';
import { ImportarNota, tiposImportacao } from './importar-nota.jsx';
import { modelos, nomeRegistro, opcao, ref, rotulo } from './modelos.js';
import { Carregando, Dialogo, Etiqueta, Falha, Paginas, Selecao, SelecaoUnidade, Vazio, opcoes, opcoesRegistro, useDados, useListas } from './ui.jsx';
import { preencherVinculosUnicos } from './vinculos.js';

const filtrosExtras = {
  baixo: opcao('baixo', 'Nível de estoque', ['true']),
  ferramentaId: ref('ferramentaId', 'Ferramenta', 'ferramentas'),
  pecaId: ref('pecaId', 'Peça', 'pecas'),
};

const acoesConfirmacao = { arquivar: 'Arquivar', excluir: 'Excluir definitivamente', estorno: 'Estornar' };

function campoDo(modelo, chave) {
  return [...modelo.campos, ...(modelo.extras || [])].find((c) => c.chave === chave) || filtrosExtras[chave];
}

function valoresFiltrados(c, listas, valores) {
  return (listas[c.origem] || []).filter((item) => {
    if (c.chave === 'dependenciaIds' && item.id === valores.id) return false;
    if (c.chave === 'etapaId' && valores.pecaId && String(item.pecaId) !== String(valores.pecaId)) return false;
    if (valores.projetoId && item.projetoId && c.chave !== 'despesaId') return String(item.projetoId) === String(valores.projetoId);
    return true;
  });
}

export function CampoFormulario({ campo: c, valores, aoAlterar, listas, registro }) {
  const valor = valores[c.chave] ?? '';
  const mudar = (v) => aoAlterar(c.chave, v);
  const bloqueado = Boolean(registro) && c.fixo;
  if (c.tipo === 'ref') {
    return <Selecao label={c.label} valor={valor} aoMudar={mudar} requerido={c.requerido} desativado={bloqueado}
      opcoes={opcoesRegistro(c.origem, valoresFiltrados(c, listas, valores))} vazio="Selecione" />;
  }
  if (c.tipo === 'opcao') return <Selecao label={c.label} valor={valor} aoMudar={mudar} opcoes={opcoes(c.opcoes)} requerido={c.requerido} />;
  if (c.tipo === 'unidade') return <SelecaoUnidade valor={valor} aoMudar={mudar} unidadeAnterior={registro?.unidade} />;
  if (c.tipo === 'multi') return <EscolhaMultipla c={c} itens={valoresFiltrados(c, listas, valores)} valor={valor} mudar={mudar} />;
  if (c.tipo === 'booleano') return <label className="campo checkbox"><input type="checkbox" checked={Boolean(valor)}
    onChange={(e) => mudar(e.target.checked)} />{c.label}</label>;
  if (c.tipo === 'area') return <label className="campo campo-largo"><span>{c.label}</span>
    <textarea rows="3" maxLength={c.maxLength || 20000} required={c.requerido} value={valor} onChange={(e) => mudar(e.target.value)} /></label>;
  if (c.tipo === 'data') return <CampoData label={c.label} valor={valor} aoMudar={mudar} requerido={c.requerido} desativado={bloqueado} />;
  const numerico = ['moeda', 'inteiro', 'quantidade'].includes(c.tipo);
  const tipo = { hora: 'time', email: 'email' }[c.tipo] || (numerico ? 'number' : 'text');
  const passo = { moeda: '0.01', quantidade: '0.0001' }[c.tipo] || '1';
  return <label className="campo"><span>{c.label}</span>
    <input type={tipo} value={valor} required={c.requerido} min={numerico ? c.min ?? 0 : undefined}
      max={c.max} step={numerico ? passo : undefined} maxLength={tipo === 'text' || tipo === 'email' ? 255 : undefined}
      inputMode={c.tipo === 'moeda' || c.tipo === 'quantidade' ? 'decimal' : undefined}
      disabled={bloqueado} onChange={(e) => mudar(e.target.value)} />
  </label>;
}

function EscolhaMultipla({ c, itens, valor, mudar }) {
  const [busca, setBusca] = useState('');
  const escolhidos = Array.isArray(valor) ? valor.map(String) : [];
  const exibidos = itens.filter((item) => nomeRegistro(c.origem, item).toLowerCase().includes(busca.toLowerCase()));
  return <fieldset className="campo campo-largo escolha-multipla">
    <legend>{c.label} <small>{escolhidos.length ? `(${escolhidos.length} selecionados)` : ''}</small></legend>
    {itens.length > 6 && <input type="search" placeholder="Buscar opções" aria-label={`Buscar ${c.label.toLowerCase()}`}
      value={busca} onChange={(e) => setBusca(e.target.value)} />}
    <div>{exibidos.length ? exibidos.map((item) => {
      const id = String(item.id);
      return <label key={id}><input type="checkbox" checked={escolhidos.includes(id)} onChange={(e) =>
        mudar(e.target.checked ? [...escolhidos, id] : escolhidos.filter((v) => v !== id))} />
        {nomeRegistro(c.origem, item)}</label>;
    }) : <span className="secundario">Nenhuma opção disponível.</span>}</div>
  </fieldset>;
}

function iniciar(campos, registro, iniciais) {
  return { id: registro?.id, ...Object.fromEntries(campos.map((c) => [
    c.chave, registro?.[c.chave] ?? iniciais?.[c.chave] ?? (typeof c.inicial === 'function' ? c.inicial() : c.inicial ?? (c.tipo === 'ref' ? undefined : '')),
  ])) };
}

export function corpoFormulario(campos, valores) {
  return Object.fromEntries(campos.map((c) => {
    const valor = valores[c.chave];
    if (c.tipo === 'multi') return [c.chave, (valor || []).map(Number)];
    if (['ref', 'inteiro', 'moeda', 'quantidade'].includes(c.tipo)) return [c.chave, valor === '' || valor == null ? null : Number(valor)];
    if (c.tipo === 'hora') return [c.chave, valor ? String(valor).slice(0, 5) : null];
    return [c.chave, typeof valor === 'string' ? valor.trim() || null : valor];
  }));
}

export function Editor({ rota, registro, iniciais, aoFechar, aoSalvar }) {
  const modelo = modelos[rota];
  const [rascunho, setValores] = useState(() => iniciar(modelo.campos, registro, iniciais));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [chave] = useState(() => rota === 'movimentacoes' ? Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (b) => b.toString(16).padStart(2, '0')).join('') : null);
  const { listas, carregando, erro: erroListas } = useListas(modelo.campos.map((c) => c.origem));
  const valores = registro ? rascunho : preencherVinculosUnicos(rascunho, listas);
  const campos = modelo.campos.filter((c) => (!c.somente || c.somente === valores.tipo)
    && (!c.exceto || c.exceto !== valores.tipo) && (!c.somenteStatus || c.somenteStatus === valores.status));
  const produto = rota === 'movimentacoes' ? listas.produtos?.find(({ id }) => String(id) === String(valores.produtoId)) : null;

  function alterar(chave, valor) {
    setValores((estado) => {
      const proximo = { ...estado, [chave]: valor };
      if (chave === 'projetoId') {
        for (const c of modelo.campos) {
          if (c.chave !== chave && c.origem && (listas[c.origem] || []).some((item) => item.projetoId)) {
            proximo[c.chave] = c.tipo === 'multi' ? [] : '';
          }
        }
      }
      if (chave === 'pecaId' && rota === 'etapas') proximo.dependenciaIds = [];
      return proximo;
    });
  }

  async function salvar(evento) {
    evento.preventDefault();
    setErro('');
    if (rota === 'checklists' && Boolean(valores.etapaId) === Boolean(valores.pendenciaId)) {
      setErro('Selecione somente uma etapa ou uma pendência.');
      return;
    }
    setSalvando(true);
    try {
      const body = corpoFormulario(campos, valores);
      if (registro) body.versao = registro.versao;
      const item = await api(`/${rota}${registro ? '/' + registro.id : ''}`, { method: registro ? 'PATCH' : 'POST', body, chave });
      aoSalvar(item);
    } catch (e) { setErro(e.message); }
    finally { setSalvando(false); }
  }

  const titulo = registro ? `Editar ${modelo.singular}` : modelo.acao || `Cadastrar ${modelo.singular}`;
  return <Dialogo titulo={titulo} largo aoFechar={aoFechar}>
    {carregando ? <Carregando /> : <form className="formulario" onSubmit={salvar}>
      <Falha mensagem={erro || erroListas} />
      <div className="grade-formulario">{campos.map((c) => <CampoFormulario key={c.chave}
        campo={c.chave === 'quantidade' && produto?.quantidadePorUnidade != null ? { ...c, label: 'Quantidade de embalagens' } : c}
        valores={valores} listas={listas} aoAlterar={alterar} registro={registro} />)}</div>
      {rota === 'despesas' && <div className="total-formulario"><span>Valor total</span>
        <strong>{moeda(Number(valores.quantidade || 0) * Number(valores.valorUnitario || 0))}</strong></div>}
      {rota === 'atividades' && <div className="total-formulario"><span>Tempo efetivo</span>
        <strong>{horas(tempoAtividade(valores))}</strong></div>}
      <div className="rodape-formulario"><button type="button" className="botao" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="botao primario" disabled={salvando || Boolean(erroListas)}>{salvando ? 'Salvando…' : 'Salvar'}</button></div>
    </form>}
  </Dialogo>;
}

function tempoAtividade(v) {
  if (!v.inicio || !v.termino) return 0;
  const minutos = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  return Math.max(0, ((minutos(v.termino) - minutos(v.inicio) + 1440) % 1440) - Number(v.intervaloMinutos || 0));
}

export function valorCelula(c, item, listas = {}) {
  const v = item[c.chave];
  if (c.tipo === 'alerta') return v ? <span className="etiqueta atencao">Estoque baixo</span> : <span className="etiqueta positivo">Regular</span>;
  if (v === null || v === undefined || v === '') return '—';
  switch (c.tipo) {
    case 'opcao': return <Etiqueta valor={v} />;
    case 'ref': {
      const refItem = (listas[c.origem] || []).find((r) => String(r.id) === String(v));
      return refItem ? nomeRegistro(c.origem, refItem) : `#${v}`;
    }
    case 'multi': return v.length ? v.map((id) => {
      const refItem = (listas[c.origem] || []).find((r) => r.id === id);
      return refItem ? nomeRegistro(c.origem, refItem) : `#${id}`;
    }).join(', ') : '—';
    case 'data': return dataBr(v);
    case 'instante': return new Date(v).toLocaleString('pt-BR', {
      timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    case 'hora': return String(v).slice(0, 5);
    case 'duracao': return horas(v);
    case 'moeda': return moeda(v);
    case 'inteiro': return c.semAgrupamento ? String(v) : numero(v);
    case 'quantidade': return numero(v);
    case 'booleano': if (c.chave === 'maoObraPropria') return v ? 'Sim' : 'Não';
      return <span className={`etiqueta ${v ? 'positivo' : 'neutro'}`}>{v ? 'Concluído' : 'Pendente'}</span>;
    default: return String(v);
  }
}

export function Registros({ rota, parametros, revisao, notificar, atualizar }) {
  const modelo = modelos[rota];
  const [filtros, setFiltros] = useState(() => Object.fromEntries([...Object.entries(parametros)].filter(([k]) => k !== 'registro' && k !== 'novo')));
  const [busca, setBusca] = useState(filtros.q || '');
  const [pagina, setPagina] = useState(0);
  const [avancados, setAvancados] = useState(Object.keys(filtros).length > 0);
  const [visao, setVisao] = useState(rota === 'atividades' ? 'linha' : 'tabela');
  const [modal, setModal] = useState(parametros.novo ? { tipo: 'novo' } : null);
  const [detalheId, setDetalheId] = useState(parametros.registro || null);
  const [erro, setErro] = useState('');
  const [agindo, setAgindo] = useState(false);
  const colunas = modelo.colunas.map((chave) => campoDo(modelo, chave));
  const camposFiltro = (modelo.filtros || []).map((chave) => campoDo(modelo, chave));
  const dados = useDados(`/${rota}${query({ ...filtros, pagina, tamanho: 12 })}`, revisao);
  const item = useDados(detalheId ? `/${rota}/${detalheId}` : null, revisao);
  const { listas, erro: erroLista } = useListas([...modelo.campos, ...camposFiltro].map((c) => c.origem), revisao);
  const total = dados.dados?.total || 0;

  useEffect(() => {
    const espera = setTimeout(() => {
      setFiltros((atual) => atual.q === busca ? atual : { ...atual, q: busca });
      setPagina(0);
    }, 260);
    return () => clearTimeout(espera);
  }, [busca]);

  function filtrar(chave, valor) {
    setFiltros((atual) => ({ ...atual, [chave]: valor }));
    setPagina(0);
  }

  function fechar() {
    setModal(null);
    setDetalheId(null);
    if (parametros.registro || parametros.novo) {
      const { registro, novo, ...resto } = parametros;
      navegar(rota, resto);
    }
  }

  function confirmar(tipo, registro) {
    setErro('');
    setModal({ tipo, registro });
  }

  async function operacao(tipo, registro) {
    if (agindo) return;
    setAgindo(true);
    setErro('');
    try {
      if (tipo === 'estorno') {
        await api(`/movimentacoes/${registro.id}/estorno`, { method: 'POST' });
        notificar('Consumo estornado.');
      } else {
        await api(`/${rota}/${registro.id}${tipo === 'excluir' ? '/definitivo' : ''}`, { method: 'DELETE' });
        notificar(tipo === 'excluir' ? 'Registro excluído.' : 'Registro arquivado.');
        if (dados.dados?.itens.length === 1 && pagina > 0) setPagina(pagina - 1);
      }
      fechar();
      atualizar();
    } catch (e) { setErro(e.message); }
    finally { setAgindo(false); }
  }

  const podeCriar = !modelo.imutavel || modelo.especial;
  const temData = !['fornecedores', 'checklists', 'categorias-pecas', 'categorias-ferramentas', 'categorias-produtos',
    'categorias-despesas', 'tipos-servicos', 'auditoria', 'historico-status'].includes(rota);
  const selecionado = modal?.registro || item.dados;
  const temFiltros = Object.values(filtros).some(Boolean);
  const acaoConfirmada = acoesConfirmacao[modal?.tipo];

  return <>
    <section className="cartao tabela-cartao">
      <div className="barra-tabela">
        <label className="busca"><Search size={17} /><input type="search" aria-label="Pesquisar registros" placeholder="Pesquisar registros"
          value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        <div className="barra-acoes">
          {(camposFiltro.length > 0 || temData) && <button className={`botao ${avancados ? 'selecionado' : ''}`}
            type="button" aria-expanded={avancados} onClick={() => setAvancados(!avancados)}><Filter size={16} />Filtros</button>}
          {rota === 'atividades' && <button className="botao" type="button" onClick={() => setVisao(visao === 'linha' ? 'tabela' : 'linha')}>
            {visao === 'linha' ? <List size={16} /> : <BookOpen size={16} />}{visao === 'linha' ? 'Tabela' : 'Linha do tempo'}</button>}
          {tiposImportacao.some(({ id }) => id === rota) && <button className="botao" type="button" onClick={() => setModal({ tipo: 'importar' })}>
            <FileScan size={17} />Importar nota fiscal</button>}
          {podeCriar && <button className="botao primario" type="button" onClick={() => setModal({ tipo: 'novo' })}>
            <Plus size={18} />{modelo.acao || `Cadastrar ${modelo.singular}`}</button>}
        </div>
      </div>
      {avancados && <div className="filtros-tabela">
        {camposFiltro.map((c) => <Selecao key={c.chave} label={c.label} valor={filtros[c.chave]} aoMudar={(v) => filtrar(c.chave, v)}
          vazio="Todos" opcoes={c.tipo === 'ref' ? opcoesRegistro(c.origem, valoresFiltrados(c, listas, filtros))
            : c.chave === 'baixo' ? [{ id: 'true', nome: 'Somente estoque baixo' }] : opcoes(c.opcoes)} />)}
        {temData && [['de', 'De'], ['ate', 'Até']].map(([chave, label]) =>
          <CampoData key={chave} label={label} valor={filtros[chave]} aoMudar={(v) => filtrar(chave, v)} />)}
        {temFiltros && <button className="botao simples" type="button" onClick={() => { setFiltros({}); setBusca(''); setPagina(0); }}>Limpar filtros</button>}
      </div>}
      <Falha mensagem={dados.erro || erroLista} />
      {dados.carregando ? <Carregando /> : dados.dados?.itens.length ? <>
        {visao === 'linha' ? <LinhaTempo itens={dados.dados.itens} listas={listas} aoAbrir={(r) => setModal({ tipo: 'ver', registro: r })} />
          : <div className="rolagem-tabela" data-recurso={rota}><table><thead><tr>{colunas.map((c) => <th key={c.chave}>{c.label}</th>)}<th>Ações</th></tr></thead>
            <tbody>{dados.dados.itens.map((r) => <tr key={r.id}>
              {colunas.map((c, i) => <td key={c.chave} className={i === 0 ? 'celula-principal' : ''}>{valorCelula(c, r, listas)}</td>)}
              <td><button type="button" className="botao icone simples" aria-label={`Abrir ${nomeRegistro(rota, r)}`} onClick={() => setModal({ tipo: 'ver', registro: r })}><Eye size={17} /></button>
                {!modelo.imutavel && <button type="button" className="botao icone simples" aria-label={`Editar ${nomeRegistro(rota, r)}`} onClick={() => setModal({ tipo: 'editar', registro: r })}><Edit3 size={16} /></button>}
                {modelo.exclusaoDefinitiva && <button type="button" className="botao icone perigo" title="Excluir"
                  aria-label={`Excluir ${nomeRegistro(rota, r)}`} onClick={() => confirmar('excluir', r)}><Trash2 size={16} /></button>}</td>
            </tr>)}</tbody>
          </table></div>}
        <Paginas pagina={pagina} total={total} tamanho={12} aoMudar={setPagina} />
      </> : !dados.erro && <Vazio titulo={temFiltros ? 'Nenhum resultado para estes filtros' : 'Nenhum registro cadastrado'}
        detalhe={temFiltros ? 'Altere a busca ou remova um filtro.' : podeCriar ? `Use o botão acima para cadastrar ${modelo.singular}.` : undefined} />}
    </section>
    {detalheId && !modal && item.carregando && <Dialogo titulo="Carregando registro" aoFechar={fechar}><Carregando /></Dialogo>}
    {detalheId && !modal && item.erro && <Dialogo titulo="Detalhes do registro" aoFechar={fechar}><Falha mensagem={item.erro} /></Dialogo>}
    {((modal?.tipo === 'ver') || (detalheId && !modal && item.dados)) && selecionado &&
      <Detalhes rota={rota} modelo={modelo} registro={selecionado} listas={listas} aoFechar={fechar}
        aoEditar={() => setModal({ tipo: 'editar', registro: selecionado })}
        aoArquivar={() => confirmar('arquivar', selecionado)}
        aoExcluir={modelo.exclusaoDefinitiva ? () => confirmar('excluir', selecionado) : undefined}
        aoEstornar={() => confirmar('estorno', selecionado)} />}
    {['novo', 'editar'].includes(modal?.tipo) && <Editor key={`${rota}-${modal.registro?.id || 'novo'}`} rota={rota} registro={modal.registro}
      iniciais={parametros} aoFechar={fechar} aoSalvar={() => { notificar('Registro salvo.'); fechar(); atualizar(); }} />}
    {modal?.tipo === 'importar' && <ImportarNota rota={rota} projetoId={filtros.projetoId} aoFechar={fechar}
      aoSalvar={(total) => { notificar(total === 1 ? '1 item importado.' : `${total} itens importados.`); setPagina(0); fechar(); atualizar(); }} />}
    {acaoConfirmada && <Dialogo titulo={`${acaoConfirmada} ${modal.tipo === 'estorno' ? 'consumo' : modelo.singular}`}
      aoFechar={() => { if (!agindo) fechar(); }}>
      <div className="formulario"><p>{modal.tipo === 'estorno'
        ? 'A quantidade retornará ao estoque e será retirada do custo da atividade.'
        : `${acaoConfirmada} “${nomeRegistro(rota, modal.registro)}”?`}</p>
        {modal.tipo === 'excluir' && <p>{rota === 'produtos'
          ? 'A exclusão é permanente e remove também a entrada inicial de estoque, se houver.'
          : 'A exclusão é permanente.'}</p>}
        <Falha mensagem={erro} /><div className="rodape-formulario">
          <button className="botao" type="button" disabled={agindo} onClick={fechar}>Cancelar</button>
          <button className={`botao ${modal.tipo === 'excluir' ? 'perigo' : 'primario'}`} type="button" disabled={agindo}
            onClick={() => operacao(modal.tipo, modal.registro)}>{agindo ? 'Processando…' : acaoConfirmada}</button>
        </div></div>
    </Dialogo>}
  </>;
}

function Detalhes({ rota, modelo, registro, listas, aoFechar, aoEditar, aoArquivar, aoExcluir, aoEstornar }) {
  const campos = [...modelo.campos, ...(modelo.extras || [])];
  const vinculos = acoesRegistro(rota, registro);
  return <Dialogo titulo={nomeRegistro(rota, registro)} aoFechar={aoFechar} largo>
    <div className="formulario">
      <dl className="detalhes-registro">{campos.map((c) => <div className={c.tipo === 'area' ? 'campo-largo' : ''} key={c.chave}>
        <dt>{c.label}</dt><dd>{valorCelula(c, registro, listas)}</dd></div>)}</dl>
      {vinculos.length > 0 && <div className="atalhos-registro">{vinculos.map(([alvo, filtros, texto, Icone]) =>
        <a key={texto} className="botao" href={`#/${alvo}${query(filtros)}`}><Icone size={16} />{texto}</a>)}</div>}
      <div className="rodape-formulario">
        {!modelo.imutavel && <button className="botao" type="button" onClick={aoArquivar}>Arquivar</button>}
        {aoExcluir && <button className="botao perigo" type="button" onClick={aoExcluir}><Trash2 size={16} />Excluir</button>}
        {rota === 'movimentacoes' && registro.tipo === 'CONSUMO' && <button className="botao perigo" type="button" onClick={aoEstornar}><RotateCcw size={16} />Estornar</button>}
        {!modelo.imutavel && <button className="botao primario" type="button" onClick={aoEditar}><Edit3 size={16} />Editar</button>}
      </div>
    </div>
  </Dialogo>;
}

function acoesRegistro(rota, r) {
  switch (rota) {
    case 'projetos': return [
      ['dashboard', { projetoId: r.id }, 'Dashboard do projeto', Columns3], ['pecas', { projetoId: r.id }, 'Peças', Package],
      ['atividades', { projetoId: r.id }, 'Diário', BookOpen], ['galeria', { projetoId: r.id }, 'Galeria', Image],
      ['planejamento', { projetoId: r.id }, 'Planejamento', CalendarDays], ['historico-status', { projetoId: r.id }, 'Histórico de status', List]];
    case 'veiculos': return [['projetos', { veiculoId: r.id }, 'Projetos do veículo', Columns3]];
    case 'pecas': return [
      ['etapas', { projetoId: r.projetoId, pecaId: r.id }, 'Etapas', ClipboardList],
      ['atividades', { projetoId: r.projetoId, pecaId: r.id }, 'Histórico de trabalho', BookOpen],
      ['galeria', { projetoId: r.projetoId, pecaId: r.id }, 'Fotografias', Image]];
    case 'atividades': return [
      ['movimentacoes', { atividadeId: r.id, tipo: 'CONSUMO' }, 'Consumo da atividade', Package],
      ['galeria', { projetoId: r.projetoId, atividadeId: r.id }, 'Fotografias', Image]];
    case 'etapas': return [['checklists', { etapaId: r.id }, 'Checklist', ClipboardList],
      ['galeria', { projetoId: r.projetoId, etapaId: r.id, pecaId: r.pecaId }, 'Fotos da etapa', Image]];
    case 'pendencias': return [['checklists', { pendenciaId: r.id }, 'Checklist', ClipboardList]];
    case 'produtos': return [['movimentacoes', { produtoId: r.id }, 'Movimentações', Package]];
    case 'ferramentas': return [['atividades', { ferramentaId: r.id }, 'Histórico de uso', BookOpen],
      ['manutencoes', { ferramentaId: r.id }, 'Manutenções', Wrench]];
    case 'despesas': return [['galeria', { projetoId: r.projetoId, despesaId: r.id, fase: 'NOTA_FISCAL' }, 'Comprovantes', Image],
      ['pagamentos', { despesaId: r.id }, 'Pagamento', List]];
    default: return [];
  }
}

function LinhaTempo({ itens, listas, aoAbrir }) {
  return <div className="linha-tempo">{itens.map((a, i) => <div className="evento" key={a.id}>
    <div className="evento-data">{i === 0 || itens[i - 1].data !== a.data ? <time dateTime={a.data}>{dataBr(a.data)}</time> : ''}</div>
    <span className="evento-marca" aria-hidden />
    <button className="evento-conteudo" type="button" onClick={() => aoAbrir(a)}><div>
      <strong>{a.descricao}</strong>
      <span>{valorCelula(campoDo(modelos.atividades, 'projetoId'), a, listas)} · {a.responsavel}</span></div>
      <div className="evento-duracao"><span>{horas(a.minutosEfetivos)}</span><ChevronRight size={18} /></div>
    </button>
  </div>)}</div>;
}
