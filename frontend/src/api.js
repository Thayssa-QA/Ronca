import { guardarLocal, lerLocal, limparLeituras, removerLeitura } from './armazenamento-offline.js';

const perfilLocal = 'ronca-perfil-offline';
export const eventoRedeApi = 'ronca-rede-api';
let apiDisponivel = true;

function informarRede(disponivel) {
  if (apiDisponivel === disponivel) return;
  apiDisponivel = disponivel;
  window.dispatchEvent(new CustomEvent(eventoRedeApi, { detail: disponivel }));
}

export const sessao = {
  obter() {
    try { return JSON.parse(sessionStorage.getItem('ronca-sessao') || sessionStorage.getItem(perfilLocal) || localStorage.getItem(perfilLocal)); }
    catch { return null; }
  },
  gravar(valor) {
    if (valor) {
      const perfil = JSON.stringify({ usuario: valor.usuario });
      sessionStorage.setItem('ronca-sessao', JSON.stringify(valor));
      sessionStorage.setItem(perfilLocal, perfil);
      localStorage.setItem(perfilLocal, perfil);
    } else {
      const conta = this.obter()?.usuario.id;
      sessionStorage.removeItem('ronca-sessao');
      sessionStorage.setItem(perfilLocal, 'null');
      try {
        if (JSON.parse(localStorage.getItem(perfilLocal))?.usuario.id === conta) localStorage.removeItem(perfilLocal);
      } catch { localStorage.removeItem(perfilLocal); }
      if (conta) limparLeituras(String(conta)).catch(() => {});
    }
  },
  expirar() {
    const atual = this.obter();
    if (atual) sessionStorage.setItem(perfilLocal, JSON.stringify({ usuario: atual.usuario }));
    sessionStorage.removeItem('ronca-sessao');
  },
};

export function query(params = {}) {
  const valores = Object.entries(params).filter(([, v]) => v != null && v !== '');
  return valores.length ? '?' + new URLSearchParams(valores).toString() : '';
}

export class ErroRequisicao extends Error {
  constructor(mensagem, status) {
    super(mensagem);
    this.status = status;
  }
}

async function lerListaOffline(url, conta) {
  const filtros = url.searchParams;
  const pagina = Number(filtros.get('pagina') || 0);
  const tamanho = Number(filtros.get('tamanho') || 20);
  let itens;
  if (url.pathname === '/api/produtos') {
    const { dados } = await lerLocal('leituras', conta, 'produtos:' + (filtros.get('grupo') || '')) || {};
    const q = filtros.get('q')?.trim().toLowerCase();
    const categoriaId = filtros.get('categoriaId');
    const fornecedorId = filtros.get('fornecedorId');
    const baixo = filtros.get('baixo') === 'true';
    const de = filtros.get('de');
    const ate = filtros.get('ate');
    itens = dados?.filter((item) =>
      (!q || [item.nome, item.marca, item.unidade].some((valor) => valor?.toLowerCase().includes(q))) &&
      (!categoriaId || String(item.categoriaId) === categoriaId) && (!fornecedorId || String(item.fornecedorId) === fornecedorId) &&
      (!baixo || item.estoqueBaixo) && (!de || item.dataCompra >= de) && (!ate || (item.dataCompra && item.dataCompra <= ate)));
  } else if (url.pathname === '/api/trabalhos' && filtros.get('emAndamento') === 'true') {
    const { dados } = await lerLocal('leituras', conta, 'trabalhos-abertos') || {};
    const pecaId = filtros.get('pecaId');
    itens = dados?.filter((item) => !pecaId || String(item.pecaId) === pecaId);
  }
  if (itens) return { itens: itens.slice(pagina * tamanho, (pagina + 1) * tamanho), pagina, tamanho, total: itens.length };
}

export async function api(rota, { body, signal, method = 'GET', arquivo = false, chave, contaEsperada } = {}) {
  const conta = sessao.obter();
  const token = conta?.token;
  const owner = conta?.usuario.id;
  if (contaEsperada != null && (owner !== contaEsperada || !token)) throw new ErroRequisicao('Entre novamente para sincronizar.', 401);
  const publica = rota.startsWith('/auth/') && rota !== '/auth/me';
  const url = new URL('/api' + rota, window.location.origin);
  if (url.searchParams.get('pagina') === '0') url.searchParams.delete('pagina');
  url.searchParams.sort();
  const chaveLocal = url.pathname + url.search;
  const cacheavel = method === 'GET' && (!arquivo || rota.startsWith('/anexos/')) && (owner || rota === '/auth/configuracao');
  const donoCache = owner && !publica ? String(owner) : 'publico';
  const lerCache = async () => {
    const entrada = cacheavel && await lerLocal('leituras', donoCache, chaveLocal).catch(() => null);
    const dados = entrada?.dados ?? (cacheavel && !arquivo ? await lerListaOffline(url, donoCache).catch(() => null) : null);
    signal?.throwIfAborted();
    if (dados != null) return dados;
    throw new ErroRequisicao(method === 'GET' ? 'Abra esta tela com conexão para disponibilizar os dados offline.'
      : 'Esta operação precisa de conexão.', 0);
  };
  if (conta && !token && !publica) {
    if (method === 'GET') return lerCache();
    throw new ErroRequisicao('Entre novamente para enviar alterações ao servidor.', 401);
  }
  if (navigator.onLine === false) return lerCache();

  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (chave) headers['Idempotency-Key'] = chave;
  let conteudo = body;
  if (body != null && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    conteudo = JSON.stringify(body);
  }
  let resposta;
  try {
    resposta = await fetch(url, { method, headers, body: conteudo, signal });
  } catch (erro) {
    if (signal?.aborted) throw erro;
    informarRede(false);
    return lerCache();
  }
  const indisponivel = [502, 503, 504].includes(resposta.status);
  informarRede(!indisponivel);
  if (method === 'GET' && indisponivel) {
    return lerCache().catch((erro) => {
      if (erro.status !== 0) throw erro;
      throw new ErroRequisicao('Servidor indisponível. Esta tela ainda não está disponível offline.', resposta.status);
    });
  }
  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    if (resposta.status === 401 && token && !publica && sessao.obter()?.token === token) {
      window.dispatchEvent(new Event('ronca-sessao-expirada'));
    }
    if (cacheavel && [403, 404].includes(resposta.status)) await removerLeitura(donoCache, chaveLocal).catch(() => {});
    throw new ErroRequisicao(erro.mensagem || (resposta.status === 404 ? 'Registro não encontrado.' : 'Não foi possível concluir a operação.'), resposta.status);
  }
  const dados = arquivo ? await resposta.blob() : resposta.status === 204 ? null : await resposta.json();
  if (cacheavel && (publica || sessao.obter()?.token === token)) {
    await guardarLocal('leituras', { conta: donoCache, chave: chaveLocal, dados }).catch(() => {});
  }
  return dados;
}

export async function listarTodos(rota, filtros = {}, signal, contaEsperada) {
  const itens = [];
  for (let pagina = 0; ; pagina++) {
    const lote = await api('/' + rota + query({ ...filtros, pagina, tamanho: 100 }), { signal, contaEsperada });
    itens.push(...lote.itens);
    if (!lote.itens.length || itens.length >= lote.total) return itens;
  }
}

export function navegar(rota, filtros = {}) {
  window.location.hash = '/' + rota + query(filtros);
}

export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const moeda = (valor) => Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const numero = (valor) => Number(valor || 0).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
export const porcento = (valor) => `${numero(valor)}%`;
export const horas = (valor) => {
  const minutos = Math.round(Number(valor || 0));
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h ${String(m).padStart(2, '0')}min` : `${h}h`;
};
export const dataBr = (valor) => {
  if (!valor) return '—';
  if (String(valor).length === 10) return String(valor).split('-').reverse().join('/');
  return new Date(valor).toLocaleDateString('pt-BR', {
    timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric',
  });
};

export function mascararDataBr(valor) {
  const texto = valor.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return dataBr(texto);
  const digitos = texto.replace(/\D/g, '').slice(0, 8);
  return [digitos.slice(0, 2), digitos.slice(2, 4), digitos.slice(4)].filter(Boolean).join('/');
}

export function dataIsoBr(valor) {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor);
  if (!partes || partes[3] === '0000') return '';
  const [, dia, mes, ano] = partes;
  const iso = `${ano}-${mes}-${dia}`;
  const data = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(data.valueOf()) && data.toISOString().slice(0, 10) === iso ? iso : '';
}
export function hoje() {
  const partes = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}
export const tituloMes = (v) => new Date(`${v.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('pt-BR', {
  month: 'short', timeZone: 'America/Recife',
}).replace('.', '');
