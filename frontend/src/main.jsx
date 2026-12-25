import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BookOpen, CarFront, ChartNoAxesColumnIncreasing, ChevronRight, CircleDollarSign, ClipboardList,
  Gauge, Images, LogOut, Menu, Moon, Package, Settings, Sun, Truck, Wrench, X,
} from 'lucide-react';
import { eventoRedeApi, sessao } from './api.js';
import { Dashboard } from './dashboard.jsx';
import { Galeria } from './galeria.jsx';
import { modelos } from './modelos.js';
import { Planejamento } from './planejamento.jsx';
import { prepararOffline } from './preparar-offline.js';
import { Registros } from './registros.jsx';
import { Restauracao } from './restauracao.jsx';
import { Configuracoes, Entrar, Relatorios } from './telas.jsx';
import { eventoTrabalhosLocais, sincronizarTrabalhos, trabalhoPendente, trabalhosLocais } from './trabalhos-offline.js';
import { Abas, Cabecalho, Marca } from './ui.jsx';
import './style.css';

const menuPrincipal = [
  ['inicio', 'Início', Gauge], ['pecas', 'Peças', CarFront], ['trabalhos', 'Antes e depois', Images],
  ['ferramentas', 'Ferramentas', Wrench], ['produtos', 'Produtos', Package],
];
const menuAdicional = [
  ['projetos', 'Meus carros', CarFront], ['galeria', 'Galeria', Images], ['atividades', 'Diário detalhado', BookOpen],
  ['dashboard', 'Painel detalhado', Gauge], ['planejamento', 'Planejamento', ClipboardList],
  ['despesas', 'Financeiro', CircleDollarSign], ['fornecedores', 'Fornecedores', Truck],
  ['relatorios', 'Relatórios', ChartNoAxesColumnIncreasing], ['configuracoes', 'Configurações', Settings],
];

const grupos = {
  projetos: [['projetos', 'Projetos'], ['veiculos', 'Veículos']],
  planejamento: [['planejamento', 'Visão do planejamento'], ['etapas', 'Etapas'], ['pendencias', 'Pendências'], ['checklists', 'Checklists']],
  produtos: [['produtos', 'Produtos'], ['movimentacoes', 'Movimentações']],
  ferramentas: [['ferramentas', 'Ferramentas'], ['manutencoes', 'Manutenções']],
  despesas: [['despesas', 'Despesas'], ['pagamentos', 'Pagamentos']],
  configuracoes: [['configuracoes', 'Minha conta'], ['tipos-servicos', 'Tipos de serviço'], ['categorias-pecas', 'Categorias de peças'],
    ['categorias-produtos', 'Categorias de produtos'], ['categorias-ferramentas', 'Categorias de ferramentas'],
    ['categorias-despesas', 'Categorias de despesas'], ['auditoria', 'Auditoria'], ['historico-status', 'Histórico de status']],
};

const pais = Object.fromEntries(Object.entries(grupos).flatMap(([pai, itens]) => itens.map(([id]) => [id, pai])));
const itensMenu = Object.fromEntries([...menuPrincipal, ...menuAdicional].map(([id, nome]) => [id, nome]));
const semModelo = ['inicio', 'trabalhos', 'dashboard', 'planejamento', 'galeria', 'relatorios', 'configuracoes'];

function lerRota() {
  const [nome, filtros] = window.location.hash.slice(1).replace(/^\//, '').split('?');
  const rota = semModelo.includes(nome) || Object.hasOwn(modelos, nome) ? nome : 'inicio';
  return { rota, parametros: Object.fromEntries(new URLSearchParams(filtros)), chave: window.location.hash };
}

function App() {
  const [conta, setConta] = useState(sessao.obter);
  const [expirou, setExpirou] = useState(false);
  const [tema, setTema] = useState(() => localStorage.getItem('ronca-tema') === 'claro' ? 'claro' : 'escuro');
  const [rota, setRota] = useState(lerRota);
  const [menu, setMenu] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [mensagem, setMensagem] = useState('');
  const [online, setOnline] = useState(() => navigator.onLine);
  const [apiOnline, setApiOnline] = useState(true);
  const [entrando, setEntrando] = useState(false);
  const [trabalhosOffline, setTrabalhosOffline] = useState([]);
  const contaId = conta?.usuario.id;
  const token = conta?.token;

  useEffect(() => {
    const atual = sessao.obter();
    if (atual?.token) sessao.gravar(atual);
    const mudou = () => {
      setRota(lerRota()); setMenu(false);
      window.scrollTo(0, 0);
    };
    const expirado = () => { setExpirou(true); sessao.expirar(); setConta(sessao.obter()); };
    window.addEventListener('hashchange', mudou);
    window.addEventListener('ronca-sessao-expirada', expirado);
    return () => { window.removeEventListener('hashchange', mudou); window.removeEventListener('ronca-sessao-expirada', expirado); };
  }, []);

  useEffect(() => {
    const voltou = () => { setOnline(true); setRevisao((n) => n + 1); };
    const caiu = () => setOnline(false);
    const redeApi = (evento) => setApiOnline(evento.detail);
    window.addEventListener('online', voltou);
    window.addEventListener('offline', caiu);
    window.addEventListener(eventoRedeApi, redeApi);
    return () => {
      window.removeEventListener('online', voltou);
      window.removeEventListener('offline', caiu);
      window.removeEventListener(eventoRedeApi, redeApi);
    };
  }, []);

  useEffect(() => {
    if (!contaId) return;
    const controle = new AbortController();
    async function ler() {
      const locais = await trabalhosLocais(contaId).catch(() => []);
      if (!controle.signal.aborted) setTrabalhosOffline(locais);
    }
    async function enviar() {
      await ler();
      if (!token || !navigator.onLine || controle.signal.aborted) return;
      const total = await sincronizarTrabalhos(contaId).catch(() => 0);
      if (!controle.signal.aborted && total) setRevisao((n) => n + 1);
      await ler();
    }
    const aoVoltar = () => { if (!document.hidden) enviar(); };
    window.addEventListener(eventoTrabalhosLocais, enviar);
    window.addEventListener('online', enviar);
    document.addEventListener('visibilitychange', aoVoltar);
    const intervalo = setInterval(aoVoltar, 30_000);
    enviar();
    return () => {
      controle.abort();
      clearInterval(intervalo);
      window.removeEventListener(eventoTrabalhosLocais, enviar);
      window.removeEventListener('online', enviar);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [contaId, token]);

  useEffect(() => {
    if (!contaId || !token || !online) return;
    const controle = new AbortController();
    const espera = setTimeout(() => prepararOffline(contaId, controle.signal), 750);
    return () => { clearTimeout(espera); controle.abort(); };
  }, [contaId, token, online]);

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    localStorage.setItem('ronca-tema', tema);
  }, [tema]);

  useEffect(() => {
    if (!mensagem) return;
    const t = setTimeout(() => setMensagem(''), 3600);
    return () => clearTimeout(t);
  }, [mensagem]);

  if (!conta || entrando) return <Entrar expirou={expirou} aoVoltar={conta && (() => setEntrando(false))} aoEntrar={(s) => {
    sessao.gravar(s); setTrabalhosOffline([]); setConta(s); setEntrando(false); setExpirou(false); setRevisao((n) => n + 1);
  }} />;

  function sair() {
    sessao.gravar(null);
    setConta(null);
    setTrabalhosOffline([]);
    setMenu(false);
  }

  async function tentarSincronizar() {
    const total = await sincronizarTrabalhos(contaId, true).catch(() => 0);
    if (sessao.obter()?.usuario.id !== contaId) return;
    if (total) setRevisao((n) => n + 1);
    setTrabalhosOffline(await trabalhosLocais(contaId).catch(() => []));
  }

  const pendentes = trabalhosOffline.filter(trabalhoPendente);
  const falhaEnvio = pendentes.find((t) => t.erro)?.erro;
  const pagina = rota.rota;
  const pai = pais[pagina] || pagina;
  const nomePagina = itensMenu[pai] || 'Dashboard';
  const nomeSubpagina = grupos[pai]?.find(([id]) => id === pagina)?.[1];
  const props = { parametros: rota.parametros, revisao, atualizar: () => setRevisao((n) => n + 1), notificar: setMensagem };
  const iniciais = conta.usuario.nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  function itemMenu([id, nome, Icone]) {
    return <a key={id} href={`#/${id}`} className={pai === id ? 'ativo' : ''} aria-current={pai === id ? 'page' : undefined}>
      <Icone size={18} strokeWidth={1.85} /><span>{nome}</span></a>;
  }

  return <div className="app">
    <a className="pular" href="#conteudo" onClick={(e) => { e.preventDefault(); document.getElementById('conteudo')?.focus(); }}>Ir para o conteúdo</a>
    {menu && <button className="menu-cortina" type="button" aria-label="Fechar menu" onClick={() => setMenu(false)} />}
    <aside className={`sidebar ${menu ? 'menu-aberto' : ''}`}>
      <div className="sidebar-marca"><a href="#/inicio" aria-label="Ronca, abrir início"><Marca /></a>
        <button className="botao icone simples fechar-menu" type="button" aria-label="Fechar menu" onClick={() => setMenu(false)}><X size={20} /></button></div>
      <nav className="menu" aria-label="Menu principal">
        {menuPrincipal.map(itemMenu)}
        <details className="menu-adicional" open={menuAdicional.some(([id]) => id === pai)}>
          <summary>Mais opções <ChevronRight size={15} /></summary>
          {menuAdicional.map(itemMenu)}
        </details>
      </nav>
      <div className="sidebar-usuario">
        <a href="#/configuracoes" className="usuario" aria-label="Configurações da conta"><span className="avatar">{iniciais}</span>
          <span><strong>{conta.usuario.nome}</strong><small>{conta.usuario.perfil === 'DEMONSTRACAO' ? 'Conta de demonstração' : 'Minha conta'}</small></span></a>
        <button className="botao icone simples" type="button" onClick={sair} aria-label="Sair"><LogOut size={18} /></button>
      </div>
    </aside>
    <div className="area-principal">
      <header className="topbar">
        <div className="topbar-inicio"><button type="button" className="botao icone abrir-menu" aria-expanded={menu} aria-label="Abrir menu" onClick={() => setMenu(true)}><Menu size={21} /></button>
          <span className="breadcrumb"><span>Minha restauração</span><ChevronRight size={14} /><strong>{nomePagina}</strong></span></div>
        <div className="topbar-fim">
          <button className="botao icone topo-icone" type="button" aria-pressed={tema === 'claro'}
            aria-label={tema === 'escuro' ? 'Ativar modo claro' : 'Ativar modo escuro'} onClick={() => setTema(tema === 'escuro' ? 'claro' : 'escuro')}>
            {tema === 'escuro' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>
      <main className="conteudo" id="conteudo" tabIndex={-1} key={rota.chave}>
        {(!online || !apiOnline || !token || pendentes.length > 0) && <div className="status-offline">
          <p role="status">{!online ? 'Sem conexão · usando dados do aparelho.' : !apiOnline ? 'Servidor indisponível · usando dados do aparelho.'
            : !token ? 'Entre novamente para atualizar e sincronizar.' : ''}
            {pendentes.length > 0 && <span>{pendentes.length === 1 ? '1 trabalho pendente' : `${pendentes.length} trabalhos pendentes`}.
              {falhaEnvio && ` ${falhaEnvio}`}</span>}</p>
          {online && !token && <button type="button" className="botao" onClick={() => setEntrando(true)}>Entrar</button>}
          {online && token && pendentes.length > 0 && <button type="button" className="botao" onClick={tentarSincronizar}>Sincronizar</button>}
        </div>}
        {pagina === 'dashboard' && <Dashboard {...props} />}
        {pagina === 'galeria' && <Galeria {...props} />}
        {pagina === 'relatorios' && <Relatorios {...props} />}
        {['inicio', 'trabalhos'].includes(pagina) && <Restauracao inicio={pagina === 'inicio'} trabalhosOffline={trabalhosOffline} {...props} />}
        {!['dashboard', 'galeria', 'relatorios', 'inicio', 'trabalhos'].includes(pagina) && <>
          <Cabecalho titulo={pagina === pai ? nomePagina : nomeSubpagina || modelos[pagina]?.titulo}
            descricao={pagina === 'planejamento' ? 'Organize o trabalho da oficina, acompanhe dependências e controle prazos.'
              : pagina === 'configuracoes' ? 'Gerencie sua conta, os cadastros auxiliares e a auditoria.' : modelos[pagina]?.descricao} />
          {grupos[pai] && <Abas itens={grupos[pai]} atual={pagina} parametros={pai === 'planejamento' ? { projetoId: rota.parametros.projetoId } : {}} />}
          {pagina === 'planejamento' && <Planejamento {...props} />}
          {pagina === 'configuracoes' && <Configuracoes usuario={conta.usuario} tema={tema} alterarTema={setTema} notificar={setMensagem}
            alterarUsuario={(usuario) => {
              const atual = { ...conta, usuario };
              sessao.gravar(atual); setConta(atual);
            }} />}
          {Object.hasOwn(modelos, pagina) && <Registros rota={pagina} {...props} />}
        </>}
      </main>
    </div>
    <nav className="menu-celular" aria-label="Acesso rápido">{menuPrincipal.map(itemMenu)}</nav>
    {mensagem && <output className="notificacao" role="status"><span>✓</span>{mensagem}</output>}
  </div>;
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
createRoot(document.getElementById('root')).render(<App />);
