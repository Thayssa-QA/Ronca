import React, { useState } from 'react';
import { ArrowUpRight, Banknote, BookOpen, ChartNoAxesCombined, ClipboardList, Clock3, Download, Package,
  Settings, Shield, UserRound, Wrench } from 'lucide-react';
import { api, baixar, query } from './api.js';
import { Cabecalho, Cartao, Falha, Marca, Selecao, useDados } from './ui.jsx';
import { FiltrosPainel } from './dashboard.jsx';
import { rotulo } from './modelos.js';

export function Entrar({ aoEntrar, aoVoltar, expirou }) {
  const config = useDados('/auth/configuracao');
  const [cadastro, setCadastro] = useState(false);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState('');

  async function enviar(evento) {
    evento.preventDefault();
    setProcessando(true);
    setErro('');
    try {
      const body = cadastro ? { nome, email, senha } : { email, senha };
      const sessao = await api(cadastro ? '/auth/cadastro' : '/auth/login', { method: 'POST', body });
      aoEntrar(sessao);
    } catch (e) { setErro(e.message); }
    finally { setProcessando(false); }
  }

  return <main className="login">
    <div className="login-imagem" role="img" aria-label="Carro clássico laranja em uma oficina de restauração" />
    <div className="login-principal">
      <Marca />
      <div className="login-caixa">
        <h1>{cadastro ? 'Crie sua conta' : 'Acesse sua restauração'}</h1>
        <p>Organize suas peças e guarde as fotos de antes e depois.</p>
        <Falha mensagem={erro || config.erro || (expirou ? 'Sua sessão expirou. Entre novamente.' : '')} />
        <form className="login-form" onSubmit={enviar}>
          {cadastro && <label className="campo"><span>Nome</span><input autoComplete="name" required maxLength={120} value={nome}
            onChange={(e) => setNome(e.target.value)} placeholder="Seu nome" /></label>}
          <label className="campo"><span>E-mail</span><input type="email" autoComplete="username" required maxLength={254} value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" /></label>
          <label className="campo"><span>Senha</span><input type="password" autoComplete={cadastro ? 'new-password' : 'current-password'}
            value={senha} required minLength={cadastro ? 10 : undefined} maxLength={72} onChange={(e) => setSenha(e.target.value)} placeholder="Digite sua senha" /></label>
          <button type="submit" className="botao primario" disabled={processando}>{processando ? 'Validando…' : cadastro ? 'Criar conta' : 'Entrar'}</button>
        </form>
        <div className="login-atalhos">
          {aoVoltar && <button type="button" className="botao simples" onClick={aoVoltar}>Voltar aos dados locais</button>}
          {config.dados?.cadastro && <button type="button" className="botao simples" onClick={() => { setCadastro(!cadastro); setErro(''); }}>
            {cadastro ? 'Já tenho conta' : 'Criar uma conta'}</button>}
          {config.dados?.demo && !cadastro && <button type="button" className="botao simples" onClick={() => setEmail('demo@ronca.local')}>
            Usar e-mail de demonstração</button>}
        </div>
      </div>
      <footer><span>Restauração automotiva</span><span>Brasil · BRL</span></footer>
    </div>
  </main>;
}

const relatorios = [
  ['financeiro', 'Financeiro completo', 'Despesas, pagamentos, custo de projeto e orçamento.', Banknote],
  ['horas', 'Horas trabalhadas', 'Tempo efetivo, responsáveis e valor estimado da mão de obra.', Clock3],
  ['materiais', 'Consumo de materiais', 'Quantidades e custos proporcionais por atividade.', Package],
  ['ferramentas', 'Ferramentas utilizadas', 'Histórico de uso, manutenção e custos registrados.', Wrench],
  ['pendentes', 'Peças pendentes', 'Prazos, prioridades operacionais e peças em aberto.', ClipboardList],
  ['restauradas', 'Peças restauradas', 'Peças restauradas, substituídas e finalizadas.', ClipboardList],
  ['evolucao', 'Evolução do projeto', 'Progresso ponderado, prazos e tempo das etapas.', ChartNoAxesCombined],
  ['historico', 'Histórico da restauração', 'Linha do tempo de atividades, mudanças de status e anexos.', BookOpen],
];

export function Relatorios({ parametros, notificar }) {
  const [filtros, setFiltros] = useState(parametros);
  const [erro, setErro] = useState('');
  const [baixando, setBaixando] = useState('');
  async function exportar(tipo, formato) {
    setBaixando(tipo + formato);
    setErro('');
    try {
      const blob = await api(`/relatorios/${tipo}/exportar${query({ ...filtros, formato })}`, { arquivo: true });
      baixar(blob, `ronca-${tipo}.${formato}`);
      notificar('Relatório exportado.');
    } catch (e) { setErro(e.message); }
    finally { setBaixando(''); }
  }
  return <>
    <Cabecalho titulo="Relatórios" descricao="Consulte e exporte os dados da oficina em PDF ou CSV." />
    <FiltrosPainel filtros={filtros} aoMudar={setFiltros} />
    <Falha mensagem={erro} />
    <div className="grade-relatorios">{relatorios.map(([id, titulo, descricao, Icone]) =>
      <article className="cartao relatorio" key={id}>
        <span className="metrica-icone"><Icone size={20} /></span><h2>{titulo}</h2><p>{descricao}</p>
        <div>{['pdf', 'csv'].map((formato) => <button className="botao" type="button" key={formato} onClick={() => exportar(id, formato)}
          disabled={Boolean(baixando)}><Download size={16} />{baixando === id + formato ? 'Gerando…' : formato.toUpperCase()}</button>)}</div>
      </article>)}</div>
  </>;
}

export function Configuracoes({ usuario, alterarUsuario, tema, alterarTema, notificar }) {
  const config = useDados('/auth/configuracao');
  const [nome, setNome] = useState(usuario.nome);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar(e) {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    try {
      const resposta = await api('/auth/me', { method: 'PATCH', body: { nome, senhaAtual: senhaAtual || null, novaSenha: novaSenha || null } });
      alterarUsuario(resposta);
      setSenhaAtual(''); setNovaSenha('');
      notificar('Configurações salvas.');
    } catch (e) { setErro(e.message); }
    finally { setSalvando(false); }
  }
  return <div className="grade-dashboard">
    <Cartao titulo="Minha conta" descricao={`${usuario.email} · ${rotulo(usuario.perfil)}`} acao={<UserRound size={20} />}>
      <form className="formulario" onSubmit={salvar}>
        <Falha mensagem={erro} />
        <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={120} /></label>
        {usuario.perfil !== 'DEMONSTRACAO' && <div className="grade-formulario">
          <label className="campo"><span>Senha atual</span><input type="password" autoComplete="current-password" value={senhaAtual} required={Boolean(novaSenha)}
            maxLength={72} onChange={(e) => setSenhaAtual(e.target.value)} /></label>
          <label className="campo"><span>Nova senha</span><input type="password" autoComplete="new-password" value={novaSenha}
            minLength={10} maxLength={72} onChange={(e) => setNovaSenha(e.target.value)} /></label>
        </div>}
        <div className="rodape-formulario"><button type="submit" className="botao primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar conta'}</button></div>
      </form>
    </Cartao>
    <div className="grade-vertical">
      <Cartao titulo="Preferências" acao={<Settings size={20} />}>
        <div className="config-preferencias">
          <Selecao label="Tema" valor={tema} aoMudar={alterarTema} opcoes={[{ id: 'escuro', nome: 'Escuro' }, { id: 'claro', nome: 'Claro' }]} />
          <dl><div><dt>Idioma</dt><dd>Português do Brasil</dd></div><div><dt>Moeda</dt><dd>Real brasileiro (BRL)</dd></div>
            <div><dt>Fuso horário</dt><dd>America/Recife</dd></div></dl>
          <a className="botao" href="#/projetos">Configurar valor-hora por projeto <ArrowUpRight size={16} /></a>
        </div>
      </Cartao>
      <Cartao titulo="API e auditoria" acao={<Shield size={20} />}>
        <div className="config-preferencias"><a className="botao" href={config.dados?.armazenamento === 'supabase' ? '/api/openapi.json' : '/swagger-ui/index.html'} target="_blank" rel="noreferrer">OpenAPI <ArrowUpRight size={16} /></a>
          <a className="botao" href="#/auditoria">Consultar auditoria <ArrowUpRight size={16} /></a></div>
      </Cartao>
    </div>
  </div>;
}
