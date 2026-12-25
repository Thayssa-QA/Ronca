import { api } from './api.js';

export const tiposFoto = 'image/jpeg,image/png,image/webp,image/gif';

function tipoPelaExtensao(nome) {
  const ext = nome.split('.').at(-1).toLowerCase();
  return { pdf: 'application/pdf', jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png',
    gif: 'image/gif', webp: 'image/webp' }[ext] || 'application/octet-stream';
}

export function tipoAnexo(arquivo) {
  if (!arquivo?.size || arquivo.size > 20 * 1024 * 1024) throw new Error('Selecione um arquivo de até 20 MB.');
  const tipo = arquivo.type || tipoPelaExtensao(arquivo.name);
  if (![...tiposFoto.split(','), 'application/pdf'].includes(tipo)) throw new Error('Use uma foto JPEG, PNG, WebP ou GIF, ou um PDF.');
  return tipo;
}

export async function enviarAnexo(arquivo, dados, estado, { requisitar = api, chaveEnvio } = {}) {
  const tipo = tipoAnexo(arquivo);
  const metadados = { ...dados, nome: dados.nome || arquivo.name, tamanho: arquivo.size, tipo };
  const descricao = JSON.stringify(metadados);
  if (estado.current?.arquivo !== arquivo || estado.current?.descricao !== descricao) {
    estado.current = { arquivo, descricao };
  }
  const envio = estado.current;
  if (envio.anexo) return envio.anexo;
  const { armazenamento } = await requisitar('/auth/configuracao');
  if (armazenamento !== 'supabase') {
    const body = new FormData();
    body.append('dados', new Blob([JSON.stringify(dados)], { type: 'application/json' }));
    body.append('arquivo', arquivo);
    envio.anexo = await requisitar('/anexos', { method: 'POST', body });
    return envio.anexo;
  }
  if (!envio.ticket) Object.assign(envio, await requisitar('/anexos/envios', { method: 'POST', body: { ...metadados, chaveEnvio } }));
  if (envio.anexo) return envio.anexo;
  if (!envio.enviado) {
    const resposta = await fetch(envio.url, {
      method: 'PUT', body: arquivo, headers: { 'Content-Type': tipo, 'x-upsert': 'false' },
    });
    const erro = resposta.ok ? null : await resposta.json().catch(() => ({}));
    const existe = /already exists|duplicate/i.test(erro?.message || erro?.error || '');
    if (!resposta.ok && !existe) {
      estado.current = null;
      throw new Error('O armazenamento não recebeu o arquivo. Verifique o formato e tente novamente.');
    }
    envio.enviado = true;
  }
  envio.anexo = await requisitar('/anexos', { method: 'POST', body: { ticket: envio.ticket } });
  return envio.anexo;
}
