import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Camera, CarFront, Clock, Image, Images, Package, Play, Plus, Square, Upload, Wrench } from 'lucide-react';
import { api, navegar, query } from './api.js';
import { CalendarioAtividade } from './calendario-atividade.jsx';
import { tiposFoto } from './envio-anexo.js';
import { carregarFotoOriginal, carregarMiniatura } from './fotos-trabalho.js';
import { nomeRegistro } from './modelos.js';
import { guardarTrabalho, trabalhoPendente } from './trabalhos-offline.js';
import { Cabecalho, Carregando, Dialogo, Falha, Paginas, Selecao, Vazio, useDados, useListas } from './ui.jsx';

const horario = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Recife', dateStyle: 'short', timeStyle: 'short',
});

function duracao(inicio, fim) {
  const segundos = Math.max(0, Math.floor(((fim ? new Date(fim) : Date.now()) - new Date(inicio)) / 1000));
  return [Math.floor(segundos / 3600), Math.floor(segundos / 60) % 60, segundos % 60]
    .map((n) => String(n).padStart(2, '0')).join(':');
}

function TempoTrabalho({ trabalho }) {
  const [tempo, setTempo] = useState(() => duracao(trabalho.iniciadoEm, trabalho.finalizadoEm));
  useEffect(() => {
    if (trabalho.finalizadoEm) return;
    const id = setInterval(() => setTempo(duracao(trabalho.iniciadoEm)), 1000);
    return () => clearInterval(id);
  }, [trabalho.iniciadoEm, trabalho.finalizadoEm]);
  return <span className="tempo-trabalho"><Clock size={14} aria-hidden="true" />{tempo}</span>;
}

function FotoTrabalho({ id, fase, arquivo, carregar, original }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let ativo = true;
    let endereco;
    setUrl(null);
    if (!arquivo && (!id || !carregar)) return;
    const dados = arquivo ? Promise.resolve(arquivo) : (original ? carregarFotoOriginal(id) : carregarMiniatura(id));
    dados.then((blob) => {
      if (!ativo) return;
      if (blob) endereco = URL.createObjectURL(blob);
      setUrl(endereco || false);
    }).catch(() => { if (ativo) setUrl(false); });
    return () => {
      ativo = false;
      if (endereco) URL.revokeObjectURL(endereco);
    };
  }, [id, arquivo, carregar, original]);

  return <figure className="foto-trabalho">
    <div>{url ? <img src={url} alt={`Foto do ${fase.toLowerCase()}`} decoding="async" onError={() => setUrl(false)} />
      : <span><Image size={23} aria-hidden="true" />
        {url === false ? 'Foto indisponível' : id || arquivo ? 'Carregando foto' : 'Sem foto'}</span>}</div>
    <figcaption>{fase}</figcaption>
  </figure>;
}

function FotosTrabalho({ trabalho, original = false, prioridade = false }) {
  const par = useRef(null);
  const [proximo, setProximo] = useState(false);
  const economizar = navigator.connection?.saveData;
  const carregar = original || proximo || (prioridade && !economizar);
  useEffect(() => {
    if (carregar) return;
    if (typeof IntersectionObserver !== 'function') { setProximo(true); return; }
    const observador = new IntersectionObserver(([entrada]) => {
      if (!entrada.isIntersecting) return;
      observador.disconnect();
      setProximo(true);
    }, { rootMargin: economizar ? '0px' : '300px 0px' });
    observador.observe(par.current);
    return () => observador.disconnect();
  }, [carregar, economizar]);

  return <div ref={par} className="par-fotos">
    <FotoTrabalho id={trabalho.antesId} arquivo={trabalho.arquivoAntes} fase="Antes" carregar={carregar} original={original} />
    <FotoTrabalho id={trabalho.depoisId} arquivo={trabalho.arquivoDepois} fase="Depois" carregar={carregar} original={original} />
  </div>;
}

function CartaoTrabalho({ trabalho, aoFinalizar, aoAbrir, prioridade }) {
  return <article className="cartao trabalho-cartao">
    <header><div><h3>{trabalho.pecaNome}</h3>{trabalho.descricao && <p>{trabalho.descricao}</p>}</div>
      <TempoTrabalho trabalho={trabalho} /></header>
    {trabalho.pendente && <span className="etiqueta atencao">Pendente de sincronização</span>}
    <FotosTrabalho trabalho={trabalho} prioridade={prioridade} />
    <footer><time dateTime={trabalho.iniciadoEm}>{horario.format(new Date(trabalho.iniciadoEm))}</time>
      {trabalho.finalizadoEm
        ? <button type="button" className="botao" onClick={() => aoAbrir(trabalho)}><Images size={16} />Ver registro</button>
        : <button type="button" className="botao primario" onClick={() => aoFinalizar(trabalho)}><Square size={15} />Finalizar trabalho</button>}</footer>
  </article>;
}

function EscolherFoto({ fase, arquivo, setArquivo, desativado }) {
  const camera = useRef(null);
  const arquivos = useRef(null);
  const [previa, setPrevia] = useState('');
  useEffect(() => {
    const url = arquivo ? URL.createObjectURL(arquivo) : '';
    setPrevia(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [arquivo]);

  function selecionar(e) {
    if (e.target.files[0]) setArquivo(e.target.files[0]);
    e.target.value = '';
  }
  return <fieldset className="mais-campos foto-registro">
    <legend>Foto do {fase.toLowerCase()} <small>Opcional</small></legend>
    {previa && <img src={previa} alt="Prévia da foto selecionada" />}
    <input ref={camera} type="file" accept={tiposFoto} capture="environment" onChange={selecionar} hidden />
    <input ref={arquivos} type="file" accept={tiposFoto} onChange={selecionar} hidden />
    <div className="barra-acoes">
      <button type="button" className="botao" disabled={desativado} onClick={() => camera.current.click()}><Camera size={17} />Tirar foto</button>
      <button type="button" className="botao" disabled={desativado} onClick={() => arquivos.current.click()}><Upload size={16} />Escolher foto</button>
      {arquivo && <button type="button" className="botao simples" disabled={desativado} onClick={() => setArquivo(null)}>Remover foto</button>}
    </div>
  </fieldset>;
}

function EditorTrabalho({ trabalho, pecas, projetos, pecaInicial, aoFechar, aoSalvar }) {
  const disponiveis = new Map(pecas.map((p) => [String(p.id), p]));
  const [pecaId, setPecaId] = useState(() => disponiveis.has(pecaInicial) ? pecaInicial : disponiveis.size === 1 ? disponiveis.keys().next().value : '');
  const [descricao, setDescricao] = useState('');
  const [arquivo, setArquivo] = useState(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [chave] = useState(() => crypto.randomUUID());
  const peca = disponiveis.get(pecaId);
  const fase = trabalho ? 'DEPOIS' : 'ANTES';
  const titulo = trabalho ? 'Finalizar trabalho' : 'Iniciar trabalho';

  async function salvar(evento) {
    evento.preventDefault();
    if (salvando || (!trabalho && !peca)) return;
    setErro('');
    setSalvando(true);
    try {
      await guardarTrabalho({ trabalho, peca, descricao, arquivo, chave });
      aoSalvar(trabalho ? 'Finalização salva no aparelho.' : 'Início salvo no aparelho.');
    } catch (e) { setErro(e.message); }
    finally { setSalvando(false); }
  }

  return <Dialogo titulo={titulo} aoFechar={() => { if (!salvando) aoFechar(); }}>
    <form className="formulario" onSubmit={salvar}>
      <Falha mensagem={erro} />
      {trabalho ? <strong>{trabalho.pecaNome}</strong> : <>
        <Selecao label="Peça" valor={pecaId} aoMudar={setPecaId} vazio="Selecione" requerido desativado={salvando}
          opcoes={pecas.map((p) => ({ id: p.id, nome: projetos.length > 1
            ? `${nomeRegistro('pecas', p)} · ${projetos.find((projeto) => projeto.id === p.projetoId)?.nome || 'Carro'}`
            : nomeRegistro('pecas', p) }))} />
        <label className="campo"><span>O que você vai fazer? <small>Opcional</small></span>
          <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={255} disabled={salvando} /></label>
      </>}
      <EscolherFoto fase={fase} arquivo={arquivo} setArquivo={setArquivo} desativado={salvando} />
      <div className="rodape-formulario">
        <button className="botao" type="button" disabled={salvando} onClick={aoFechar}>Cancelar</button>
        <button className="botao primario" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : titulo}</button>
      </div>
    </form>
  </Dialogo>;
}

export function NovoCarro({ aoFechar, aoSalvar }) {
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar(evento) {
    evento.preventDefault();
    setErro('');
    const body = Object.fromEntries(new FormData(evento.currentTarget));
    setSalvando(true);
    try { aoSalvar(await api('/projetos/novo-carro', { method: 'POST', body })); }
    catch (e) { setErro(e.message); }
    finally { setSalvando(false); }
  }
  return <Dialogo titulo="Adicionar carro" aoFechar={() => { if (!salvando) aoFechar(); }}>
    <form className="formulario" onSubmit={salvar}>
      <Falha mensagem={erro} />
      <div className="grade-formulario">
        <label className="campo"><span>Marca</span><input name="marca" required maxLength={100} /></label>
        <label className="campo"><span>Modelo</span><input name="modelo" required maxLength={100} /></label>
        <label className="campo"><span>Ano</span><input name="ano" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} /></label>
      </div>
      <div className="rodape-formulario"><button className="botao" type="button" onClick={aoFechar} disabled={salvando}>Cancelar</button>
        <button className="botao primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar carro'}</button></div>
    </form>
  </Dialogo>;
}

export function Restauracao({ inicio, parametros, revisao, atualizar, notificar, trabalhosOffline = [] }) {
  const [acao, setAcao] = useState(parametros.novo ? { tipo: 'iniciar' } : null);
  const [pagina, setPagina] = useState(0);
  const { listas, carregando, erro: erroListas } = useListas(['pecas', 'projetos'], revisao);
  const pecaId = parametros.pecaId;
  const abertas = useDados('/trabalhos' + query({ pecaId, emAndamento: true, tamanho: 100 }), revisao);
  const tamanho = inicio ? 3 : 12;
  const historico = useDados('/trabalhos' + query({ pecaId, emAndamento: false, pagina, tamanho }), revisao);
  const pecas = listas.pecas || [];
  const projetos = listas.projetos || [];
  const pendentes = trabalhosOffline.filter((t) => trabalhoPendente(t) && (!pecaId || String(t.pecaId) === pecaId))
    .map((t) => ({ ...t, id: t.idServidor || t.chave, chaveLocal: t.chave, pendente: true }));
  const idsPendentes = new Set(pendentes.map((t) => t.id));
  const andamento = [...pendentes.filter((t) => !t.finalizadoEm),
    ...(abertas.dados?.itens || []).filter((t) => !idsPendentes.has(t.id))];
  const locaisFinalizados = pendentes.filter((t) => t.finalizadoEm).sort((a, b) => b.finalizadoEm.localeCompare(a.finalizadoEm));
  const finalizados = [...(pagina === 0 ? locaisFinalizados : []),
    ...(historico.dados?.itens || []).filter((t) => !idsPendentes.has(t.id))].slice(0, tamanho);
  const ocupadas = new Set(andamento.map((t) => t.pecaId));
  const disponiveis = pecas.filter((p) => (!pecaId || String(p.id) === pecaId) && !ocupadas.has(p.id));
  const selecionada = pecas.find((p) => String(p.id) === pecaId);
  const semCarro = !carregando && !erroListas && !projetos.length;
  const podeIniciar = !carregando && !abertas.carregando && !abertas.erro && disponiveis.length > 0;
  const pronta = !abertas.carregando && !carregando && !abertas.erro && !erroListas;
  const atual = acao?.trabalho || (acao?.tipo === 'iniciar' && pecaId ? andamento[0] : null);

  function fechar() {
    setAcao(null);
    if (parametros.novo) navegar('trabalhos', { pecaId });
  }

  const iniciar = () => setAcao({ tipo: 'iniciar' });
  const finalizar = (trabalho) => setAcao({ tipo: 'finalizar', trabalho });
  const abrir = (trabalho) => setAcao({ tipo: 'ver', trabalho });
  const carros = projetos.length === 1 ? projetos[0].nome : projetos.length > 1 ? 'Meus carros' : 'Minha restauração';

  return <>
    {inicio ? <section className="restauracao-hero">
      <div><h1>{carros}</h1>
        <p>{semCarro ? 'Adicione seu carro para organizar as peças e guardar a evolução.' : 'Registre o trabalho de hoje e guarde as fotos de cada etapa da restauração.'}</p>
        <div className="barra-acoes">
          {semCarro ? <button className="botao primario" type="button" onClick={() => setAcao({ tipo: 'carro' })}><Plus size={18} />Adicionar carro</button>
            : podeIniciar ? <button className="botao primario" type="button" onClick={iniciar}><Play size={17} />Iniciar trabalho</button>
            : pronta && !pecas.length ? <a className="botao primario" href="#/pecas?novo=1"><Plus size={18} />Adicionar primeira peça</a>
            : andamento.length > 0 && <a className="botao primario" href="#andamento" onClick={(e) => {
              e.preventDefault(); document.getElementById('andamento')?.scrollIntoView({ block: 'start' });
            }}><Clock size={17} />Ver trabalhos em andamento</a>}
          {!semCarro && <a className="botao hero-secundario" href="#/projetos"><CarFront size={17} />Meus carros</a>}
        </div>
      </div>
    </section> : <Cabecalho titulo={selecionada ? `Antes e depois · ${selecionada.nome}` : 'Antes e depois'}>
      {pecaId && <a href={`#/trabalhos`} className="botao">Todas as peças</a>}
      {pecaId && selecionada && <a href={`#/galeria${query({ projetoId: selecionada.projetoId, pecaId })}`} className="botao"><Images size={17} />Fotos da peça</a>}
      {podeIniciar && (!pecaId || !andamento.length) && <button type="button" className="botao primario" onClick={iniciar}><Play size={17} />Iniciar trabalho</button>}
    </Cabecalho>}
    {inicio && <nav className="atalhos-restauracao" aria-label="Atalhos da restauração">
      {[
        ['pecas', 'Peças', `${pecas.length} cadastradas`, CarFront],
        ['trabalhos', 'Antes e depois', 'Registros de trabalho', Images],
        ['ferramentas', 'Ferramentas', 'Minhas ferramentas', Wrench],
        ['produtos', 'Produtos', 'Meu estoque', Package],
      ].map(([destino, label, detalhe, Icone]) => <a key={destino} href={`#/${destino}`} className="cartao">
        <Icone size={23} /><span><strong>{label}</strong><small>{detalhe}</small></span><ArrowRight size={16} />
      </a>)}
    </nav>}
    <Falha mensagem={erroListas || abertas.erro || historico.erro} />
    {andamento.length > 0 && <section id="andamento" className="secao-trabalhos">
      <h2>Em andamento</h2>
      <div className="grade-trabalhos">{andamento.map((trabalho, indice) =>
        <CartaoTrabalho key={trabalho.id} trabalho={trabalho} prioridade={indice < 2} aoFinalizar={finalizar} />)}</div>
    </section>}
    {(andamento.length > 0 || finalizados.length > 0 || !inicio) && <section className="secao-trabalhos">
      <header><h2>{inicio ? 'Últimos registros' : 'Trabalhos finalizados'}</h2>
        {inicio && <a href="#/trabalhos" className="botao simples">Ver histórico <ArrowRight size={16} /></a>}</header>
      {finalizados.length ? <>
        <div className="grade-trabalhos">{finalizados.map((trabalho, indice) =>
          <CartaoTrabalho key={trabalho.id} trabalho={trabalho} prioridade={indice < 2} aoAbrir={abrir} />)}</div>
        {!inicio && historico.dados && <Paginas pagina={pagina} total={historico.dados.total} tamanho={tamanho} aoMudar={setPagina} />}
      </> : historico.carregando ? <Carregando /> : <div className="cartao"><Vazio icone={Images} titulo="Nenhum trabalho finalizado"
        detalhe={pecas.length ? 'Inicie um trabalho e registre uma foto de cada momento.' : 'Adicione uma peça para registrar a primeira restauração.'} />
        {!pecas.length && !carregando && <div className="vazio-acao"><a className="botao" href="#/pecas">Ir para peças</a></div>}</div>}
    </section>}
    {inicio && <CalendarioAtividade revisao={revisao} />}
    {acao?.tipo === 'carro' && <NovoCarro aoFechar={fechar} aoSalvar={(projeto) => {
      fechar(); atualizar(); notificar('Carro adicionado.'); navegar('pecas', { projetoId: projeto.id, novo: 1 });
    }} />}
    {acao?.tipo === 'ver' && <Dialogo titulo={atual.pecaNome} texto={atual.descricao} largo aoFechar={fechar}>
      <div className="formulario"><FotosTrabalho trabalho={atual} original />
        <div className="horarios-trabalho">
          <span>Início <time dateTime={atual.iniciadoEm}>{horario.format(new Date(atual.iniciadoEm))}</time></span>
          <span>Fim <time dateTime={atual.finalizadoEm}>{horario.format(new Date(atual.finalizadoEm))}</time></span>
        </div>
        <a href={`#/galeria${query({ projetoId: atual.projetoId, pecaId: atual.pecaId })}`} className="botao"><Images size={17} />Ver todas as fotos da peça</a>
      </div>
    </Dialogo>}
    {['iniciar', 'finalizar'].includes(acao?.tipo) && (atual || podeIniciar) &&
      <EditorTrabalho key={atual?.id || 'novo'} trabalho={atual} pecas={disponiveis} projetos={projetos} pecaInicial={pecaId}
        aoFechar={fechar} aoSalvar={(mensagem) => { fechar(); setPagina(0); notificar(mensagem); }} />}
  </>;
}
