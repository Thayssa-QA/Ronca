import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Bell, BookOpen, CalendarDays, CarFront, ChartNoAxesColumnIncreasing, ChevronRight, CircleDollarSign, ClipboardList,
  Gauge, Images, LogOut, Menu, Moon, Package, Settings, Sun, Truck, Wrench, X,
} from 'lucide-react';
import { hoje, query, sessao } from './api.js';
import { Dashboard } from './dashboard.jsx';
import { Galeria } from './galeria.jsx';
import { modelos } from './modelos.js';
import { Planejamento } from './planejamento.jsx';
import { Registros } from './registros.jsx';
import { Configuracoes, Entrar, Relatorios } from './telas.jsx';
import { Abas, Cabecalho, Marca, useDados } from './ui.jsx';
import './style.css';

const menus = [
  ['Oficina', [
    ['dashboard', 'Dashboard', Gauge], ['projetos', 'Veículos e projetos', CarFront], ['pecas', 'Peças', Wrench],
    ['atividades', 'Diário de restauração', BookOpen], ['planejamento', 'Planejamento', ClipboardList],
  ]],
  ['Gestão', [
    ['produtos', 'Produtos e estoque', Package], ['ferramentas', 'Ferramentas', Wrench], ['despesas', 'Financeiro', CircleDollarSign],
    ['fornecedores', 'Fornecedores', Truck],
  ]],
  ['Acompanhamento', [
    ['galeria', 'Galeria', Images], ['relatorios', 'Relatórios', ChartNoAxesColumnIncreasing], ['configuracoes', 'Configurações', Settings],
  ]],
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
const itensMenu = Object.fromEntries(menus.flatMap(([, itens]) => itens.map(([id, nome]) => [id, nome])));
const semModelo = ['dashboard', 'planejamento', 'galeria', 'relatorios', 'configuracoes'];

function lerRota() {
  const [nome, filtros] = window.location.hash.slice(1).replace(/^\//, '').split('?');
  const rota = semModelo.includes(nome) || Object.hasOwn(modelos, nome) ? nome : 'dashboard';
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
  const [alertas, setAlertas] = useState(false);
  const dadosAlertas = useDados(conta && alertas ? '/dashboard' : null, revisao);

  useEffect(() => {
    const mudou = () => {
      setRota(lerRota()); setMenu(false); setAlertas(false);
      window.scrollTo(0, 0);
    };
    const expirado = () => { setExpirou(true); setConta(null); sessao.gravar(null); };
    window.addEventListener('hashchange', mudou);
    window.addEventListener('ronca-sessao-expirada', expirado);
    return () => { window.removeEventListener('hashchange', mudou); window.removeEventListener('ronca-sessao-expirada', expirado); };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    localStorage.setItem('ronca-tema', tema);
  }, [tema]);

  useEffect(() => {
    if (!mensagem) return;
    const t = setTimeout(() => setMensagem(''), 3600);
    return () => clearTimeout(t);
  }, [mensagem]);

  if (!conta) return <Entrar expirou={expirou} aoEntrar={(s) => {
    sessao.gravar(s); setConta(s); setExpirou(false);
  }} />;

  function sair() {
    sessao.gravar(null);
    setConta(null);
    setAlertas(false);
    setMenu(false);
  }

  const pagina = rota.rota;
  const pai = pais[pagina] || pagina;
  const nomePagina = itensMenu[pai] || 'Dashboard';
  const nomeSubpagina = grupos[pai]?.find(([id]) => id === pagina)?.[1];
  const props = { parametros: rota.parametros, revisao, atualizar: () => setRevisao((n) => n + 1), notificar: setMensagem };
  const iniciais = conta.usuario.nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const dia = new Date(hoje() + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  return <div className="app">
    <a className="pular" href="#conteudo" onClick={(e) => { e.preventDefault(); document.getElementById('conteudo')?.focus(); }}>Ir para o conteúdo</a>
    {menu && <button className="menu-cortina" type="button" aria-label="Fechar menu" onClick={() => setMenu(false)} />}
    <aside className={`sidebar ${menu ? 'menu-aberto' : ''}`}>
      <div className="sidebar-marca"><a href="#/dashboard" aria-label="Ronca Oficina, abrir dashboard"><Marca /></a>
        <button className="botao icone simples fechar-menu" type="button" aria-label="Fechar menu" onClick={() => setMenu(false)}><X size={20} /></button></div>
      <nav className="menu" aria-label="Menu principal">
        {menus.map(([grupo, itens]) => <section key={grupo}><div className="menu-grupo">{grupo}</div>
          {itens.map(([id, nome, Icone]) => <a key={id} href={`#/${id}`} className={pai === id ? 'ativo' : ''} aria-current={pai === id ? 'page' : undefined}>
            <Icone size={17} strokeWidth={1.85} /><span>{nome}</span>{pai === id && <ChevronRight className="menu-indica" size={14} />}</a>)}
        </section>)}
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
          <span className="breadcrumb"><CarFront size={16} /><span>Oficina</span><ChevronRight size={14} /><strong>{nomePagina}</strong></span></div>
        <div className="topbar-fim">
          <span className="data-topo"><CalendarDays size={16} />{dia}</span>
          <button className="botao icone topo-icone" type="button" aria-pressed={tema === 'claro'}
            aria-label={tema === 'escuro' ? 'Ativar modo claro' : 'Ativar modo escuro'} onClick={() => setTema(tema === 'escuro' ? 'claro' : 'escuro')}>
            {tema === 'escuro' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="botao icone topo-icone" type="button" aria-expanded={alertas} aria-label="Alertas da oficina" onClick={() => setAlertas(!alertas)}><Bell size={18} /></button>
          {alertas && <aside className="alertas cartao"><strong>Alertas da oficina</strong>
            {dadosAlertas.carregando ? <p>Consultando alertas…</p> : dadosAlertas.erro ? <p>{dadosAlertas.erro}</p> : <>
              <a href="#/produtos?baixo=true">{dadosAlertas.dados?.estoqueBaixo || 0} produtos com estoque baixo</a>
              <a href="#/planejamento?visao=gantt">{dadosAlertas.dados?.resumo.atrasadas || 0} tarefas atrasadas</a>
            </>}
          </aside>}
        </div>
      </header>
      <main className="conteudo" id="conteudo" tabIndex={-1} key={rota.chave}>
        {pagina === 'dashboard' && <Dashboard {...props} />}
        {pagina === 'galeria' && <Galeria {...props} />}
        {pagina === 'relatorios' && <Relatorios {...props} />}
        {!['dashboard', 'galeria', 'relatorios'].includes(pagina) && <>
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
    {mensagem && <output className="notificacao" role="status"><span>✓</span>{mensagem}</output>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
