import { api, sessao } from './api.js';
import { guardarLocal, lerLocal } from './armazenamento-offline.js';

const emCurso = new Map();
const fila = [];
let processando = false;
let aceitaLote = true;

function contaAtiva() {
  return sessao.obter()?.usuario.id;
}

function reutilizar(owner, chave, executar) {
  const identificador = `${owner}:${chave}`;
  if (emCurso.has(identificador)) return emCurso.get(identificador);
  const tarefa = executar().finally(() => emCurso.delete(identificador));
  emCurso.set(identificador, tarefa);
  return tarefa;
}

const chaveOriginal = (id) => `/api/anexos/${id}/arquivo`;
const lerFoto = async (owner, chave) => (await lerLocal('leituras', String(owner), chave).catch(() => null))?.dados;

async function guardarFoto(owner, chave, dados) {
  if (contaAtiva() === owner) {
    await guardarLocal('leituras', { conta: String(owner), chave, dados }).catch(() => {});
  }
}

async function baixarFoto(owner, id, url) {
  if (!url || contaAtiva() !== owner) return null;
  try {
    const resposta = await fetch(url, { referrerPolicy: 'no-referrer' });
    if (!resposta.ok) return null;
    const arquivo = await resposta.blob();
    if (contaAtiva() !== owner) return null;
    await guardarFoto(owner, chaveOriginal(id), arquivo);
    return arquivo;
  } catch {
    return null;
  }
}

async function assinarLote(owner, lote) {
  if (!aceitaLote) return null;
  try {
    const { fotos } = await api('/anexos/links-fotos', {
      method: 'POST', body: { ids: lote.map((item) => item.id) }, contaEsperada: owner,
    });
    return new Map(fotos.map((foto) => [foto.id, foto.url]));
  } catch (e) {
    if (e.status !== 404 && e.status !== 405) throw e;
    aceitaLote = false;
    return null;
  }
}

async function processarFila() {
  while (fila.length) {
    const { owner } = fila[0];
    const outraConta = fila.findIndex((item) => item.owner !== owner);
    const lote = fila.splice(0, outraConta < 0 ? 12 : Math.min(12, outraConta));
    try {
      const links = await assinarLote(owner, lote);
      for (let i = 0; i < lote.length; i += 4) {
        await Promise.all(lote.slice(i, i + 4).map(async ({ id, concluir }) => {
          const foto = links ? await baixarFoto(owner, id, links.get(id))
            : await api(`/anexos/${id}/arquivo`, { arquivo: true, contaEsperada: owner }).catch(() => null);
          concluir(contaAtiva() === owner ? foto : null);
        }));
      }
    } catch {
      for (const { concluir } of lote) concluir(null);
    }
  }
  processando = false;
}

function agendarFoto(owner, id) {
  if (!navigator.onLine || contaAtiva() !== owner || !sessao.obter()?.token) return null;
  return new Promise((concluir) => {
    fila.push({ owner, id: Number(id), concluir });
    if (!processando) {
      processando = true;
      setTimeout(processarFila, 24);
    }
  });
}

function carregarOriginal(owner, id) {
  const chave = chaveOriginal(id);
  return reutilizar(owner, chave, async () => await lerFoto(owner, chave) ?? agendarFoto(owner, id));
}

export function carregarFotoOriginal(id) {
  const owner = contaAtiva();
  return owner && id ? carregarOriginal(owner, id) : Promise.resolve(null);
}

async function reduzirFoto(arquivo) {
  if (arquivo.size <= 150_000 || typeof createImageBitmap !== 'function') return arquivo;
  try {
    const imagem = await createImageBitmap(arquivo);
    try {
      const escala = Math.min(1, 640 / Math.max(imagem.width, imagem.height));
      const tela = document.createElement('canvas');
      tela.width = Math.max(1, Math.round(imagem.width * escala));
      tela.height = Math.max(1, Math.round(imagem.height * escala));
      tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
      const menor = await new Promise((resolve) => tela.toBlob(resolve, 'image/webp', 0.8));
      return menor && menor.size < arquivo.size ? menor : arquivo;
    } finally {
      imagem.close();
    }
  } catch {
    return arquivo;
  }
}

export function carregarMiniatura(id) {
  const owner = contaAtiva();
  if (!owner || !id) return Promise.resolve(null);
  const chave = chaveOriginal(id) + '#miniatura';
  return reutilizar(owner, chave, async () => {
    const guardada = await lerFoto(owner, chave);
    if (guardada) return guardada;
    const arquivo = await carregarOriginal(owner, id);
    if (!arquivo) return null;
    const menor = await reduzirFoto(arquivo);
    if (menor !== arquivo) await guardarFoto(owner, chave, menor);
    return menor;
  });
}

export function precarregarFotosRecentes(trabalhos) {
  if (!navigator.onLine || navigator.connection?.saveData) return;
  const recentes = trabalhos.slice(0, 2);
  for (const { antesId, depoisId } of recentes) {
    carregarMiniatura(antesId);
    carregarMiniatura(depoisId);
  }
}
