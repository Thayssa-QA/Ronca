export const sessao = {
  obter() {
    try { return JSON.parse(sessionStorage.getItem('ronca-sessao')); }
    catch { return null; }
  },
  gravar(valor) {
    if (valor) sessionStorage.setItem('ronca-sessao', JSON.stringify(valor));
    else sessionStorage.removeItem('ronca-sessao');
  },
};

export function query(params = {}) {
  const valores = Object.entries(params).filter(([, v]) => v != null && v !== '');
  return valores.length ? '?' + new URLSearchParams(valores).toString() : '';
}

export async function api(rota, { body, signal, method = 'GET', arquivo = false, chave } = {}) {
  const token = sessao.obter()?.token;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (chave) headers['Idempotency-Key'] = chave;
  let conteudo = body;
  if (body != null && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    conteudo = JSON.stringify(body);
  }
  const resposta = await fetch('/api' + rota, { method, headers, body: conteudo, signal });
  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    if (resposta.status === 401 && token && rota !== '/auth/login') {
      window.dispatchEvent(new Event('ronca-sessao-expirada'));
    }
    throw new Error(erro.mensagem || (resposta.status === 404 ? 'Registro não encontrado.' : 'Não foi possível concluir a operação.'));
  }
  if (arquivo) return resposta.blob();
  if (resposta.status === 204) return null;
  return resposta.json();
}

export async function listarTodos(rota, filtros = {}, signal) {
  const itens = [];
  for (let pagina = 0; ; pagina++) {
    const lote = await api('/' + rota + query({ ...filtros, pagina, tamanho: 100 }), { signal });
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
