import React, { useEffect, useId, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Gauge, LoaderCircle, X } from 'lucide-react';
import { api, listarTodos, query } from './api.js';
import { nomeRegistro, rotulo } from './modelos.js';

export function Marca() {
  return <span className="marca"><span className="marca-icone"><Gauge size={23} strokeWidth={2.3} /></span>
    <span><strong>RONCA</strong><small>RESTAURAÇÃO</small></span></span>;
}

export function Falha({ mensagem }) {
  return mensagem ? <div className="falha" role="alert"><AlertCircle size={18} />{mensagem}</div> : null;
}

export function Carregando({ texto = 'Carregando…' }) {
  return <div className="carregando" role="status"><LoaderCircle className="girar" size={19} />{texto}</div>;
}

export function Vazio({ icone: Icone = CircleHelp, titulo = 'Nenhum registro encontrado', detalhe, children }) {
  return <div className="vazio"><span className="vazio-icone"><Icone size={24} /></span>
    <strong>{titulo}</strong>{detalhe && <p>{detalhe}</p>}{children}</div>;
}

export function Etiqueta({ valor }) {
  const classe = ['CONCLUIDO', 'CONCLUIDA', 'RESTAURADA', 'FINALIZADA', 'PAGA', 'SUBSTITUIDA', 'ENTRADA'].includes(valor) ? 'positivo'
    : ['URGENTE', 'CANCELADA', 'NECESSITA_AJUSTES', 'SAIDA', 'DANO'].includes(valor) ? 'alerta'
      : ['EM_ANDAMENTO', 'EM_RESTAURACAO', 'CONSUMO', 'EM_REVISAO', 'DURANTE'].includes(valor) ? 'ativo'
        : ['PENDENTE', 'PAUSADA', 'ALTA', 'AGUARDANDO_MATERIAL', 'AGUARDANDO_COMPRA'].includes(valor) ? 'atencao' : 'neutro';
  return valor ? <span className={`etiqueta ${classe}`}>{rotulo(valor)}</span> : <span className="secundario">—</span>;
}

export function Paginas({ pagina, total, tamanho, aoMudar }) {
  const ultima = Math.max(0, Math.ceil(total / tamanho) - 1);
  return <div className="paginacao">
    <span className="secundario">{total ? `${pagina * tamanho + 1}–${Math.min((pagina + 1) * tamanho, total)} de ${total}` : '0 registros'}</span>
    <div><button type="button" className="botao icone" aria-label="Página anterior" disabled={pagina <= 0} onClick={() => aoMudar(pagina - 1)}><ChevronLeft size={17} /></button>
      <button type="button" className="botao icone" aria-label="Próxima página" disabled={pagina >= ultima} onClick={() => aoMudar(pagina + 1)}><ChevronRight size={17} /></button></div>
  </div>;
}

export function Dialogo({ titulo, texto, aoFechar, children, largo = false }) {
  const id = useId();
  const [elemento, setElemento] = useState(null);
  useEffect(() => {
    if (!elemento) return;
    elemento.showModal();
    return () => elemento.close();
  }, [elemento]);
  return <dialog ref={setElemento} className={largo ? 'dialogo largo' : 'dialogo'} aria-labelledby={id}
    onCancel={(evento) => { evento.preventDefault(); aoFechar(); }}
    onClick={(evento) => { if (evento.target === evento.currentTarget) aoFechar(); }}>
    <div className="dialogo-conteudo">
      <header><div><h2 id={id}>{titulo}</h2>{texto && <p>{texto}</p>}</div>
        <button type="button" className="botao icone" onClick={aoFechar} aria-label="Fechar"><X size={19} /></button>
      </header>
      {children}
    </div>
  </dialog>;
}

export function Cabecalho({ titulo, descricao, children }) {
  return <section className="cabecalho-pagina">
    <div><h1>{titulo}</h1>{descricao && <p>{descricao}</p>}</div>
    {children && <div className="acoes-cabecalho">{children}</div>}
  </section>;
}

export function Cartao({ titulo, descricao, acao, className = '', children }) {
  return <section className={`cartao ${className}`}>
    {titulo && <header className="cartao-cabecalho"><div><h2>{titulo}</h2>{descricao && <p>{descricao}</p>}</div>{acao}</header>}
    {children}
  </section>;
}

export function Selecao({ label, valor, aoMudar, opcoes, vazio, requerido = false, desativado = false }) {
  return <label className="campo"><span>{label}</span>
    <span className="select"><select value={valor ?? ''} required={requerido} disabled={desativado}
      onChange={(evento) => aoMudar(evento.target.value)}>
      {vazio != null && <option value="">{vazio}</option>}
      {opcoes.map(({ id, nome }) => <option key={id} value={id}>{nome}</option>)}
    </select><ChevronDown size={15} aria-hidden /></span>
  </label>;
}

export const opcoes = (valores) => valores.map((id) => ({ id, nome: rotulo(id) }));
export const opcoesRegistro = (rota, itens = []) => itens.map((item) => ({ id: item.id, nome: nomeRegistro(rota, item) }));

export function useDados(rota, revisao = 0, { manterDados = false } = {}) {
  const [estado, setEstado] = useState({ rota, dados: null, erro: '', carregando: Boolean(rota) });
  useEffect(() => {
    if (!rota) { setEstado({ rota, dados: null, erro: '', carregando: false }); return; }
    const abort = new AbortController();
    setEstado((atual) => ({ rota, dados: manterDados && atual.rota === rota ? atual.dados : null, erro: '', carregando: true }));
    api(rota, { signal: abort.signal }).then((dados) => {
      if (!abort.signal.aborted) setEstado({ rota, dados, erro: '', carregando: false });
    }).catch((erro) => {
      if (!abort.signal.aborted) setEstado({ rota, dados: null, erro: erro.message, carregando: false });
    });
    return () => abort.abort();
  }, [rota, revisao, manterDados]);
  return estado;
}

export function useListas(rotas, revisao = 0) {
  const chave = [...new Set(rotas.filter(Boolean))].sort().join('|');
  const [estado, setEstado] = useState({ listas: {}, erro: '', carregando: Boolean(chave) });
  useEffect(() => {
    const abort = new AbortController();
    if (!chave) { setEstado({ listas: {}, erro: '', carregando: false }); return; }
    setEstado({ listas: {}, erro: '', carregando: true });
    Promise.all(chave.split('|').map(async (rota) => [rota, await listarTodos(rota, {}, abort.signal)]))
      .then((pares) => setEstado({ listas: Object.fromEntries(pares), erro: '', carregando: false }))
      .catch((erro) => { if (!abort.signal.aborted) setEstado({ listas: {}, erro: erro.message, carregando: false }); });
    return () => abort.abort();
  }, [chave, revisao]);
  return estado;
}

export function usePertoDaTela(ref, { ativo = true, prioridade = false } = {}) {
  const [proximo, setProximo] = useState(false);
  const economizar = navigator.connection?.saveData;
  const carregar = ativo && (proximo || (prioridade && !economizar));
  useEffect(() => {
    if (!ativo || carregar) return;
    if (typeof IntersectionObserver !== 'function') { setProximo(true); return; }
    const observador = new IntersectionObserver(([entrada]) => {
      if (!entrada.isIntersecting) return;
      observador.disconnect();
      setProximo(true);
    }, { rootMargin: economizar ? '0px' : '300px 0px' });
    observador.observe(ref.current);
    return () => observador.disconnect();
  }, [ativo, carregar, economizar, ref]);
  return carregar;
}

const buscarArquivo = (id, signal) => api(`/anexos/${id}/arquivo`, { arquivo: true, signal });

export function useArquivo(id, arquivo, buscar = buscarArquivo) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    let objeto;
    setUrl('');
    if (arquivo) {
      objeto = URL.createObjectURL(arquivo);
      setUrl(objeto);
    } else if (id) buscar(id, abort.signal).then((blob) => {
      if (abort.signal.aborted) return;
      if (blob) objeto = URL.createObjectURL(blob);
      setUrl(objeto || false);
    }).catch(() => { if (!abort.signal.aborted) setUrl(false); });
    return () => { abort.abort(); if (objeto) URL.revokeObjectURL(objeto); };
  }, [id, arquivo, buscar]);
  return url;
}

export function Abas({ itens, atual, parametros = {} }) {
  return <nav className="abas" aria-label="Seções">
    {itens.map(([rota, nome]) => <a key={rota} href={`#/${rota}${query(parametros)}`} aria-current={rota === atual ? 'page' : undefined}>{nome}</a>)}
  </nav>;
}
