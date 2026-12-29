import { api, sessao } from './api.js';
import { alterarTrabalho, guardarLocal, lerLocal, listarLocais } from './armazenamento-offline.js';
import { enviarAnexo, tipoAnexo } from './envio-anexo.js';

export const eventoTrabalhosLocais = 'ronca-trabalhos-locais';
export const trabalhoPendente = (trabalho) => !trabalho.idServidor || (trabalho.finalizadoEm && !trabalho.enviadoFim);
export const trabalhosLocais = (owner) => listarLocais('trabalhos', String(owner));

const diaLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' });
const sincronizacoes = new Map();

export async function guardarTrabalho({ trabalho, peca, descricao, arquivo, chave }) {
  const owner = sessao.obter()?.usuario.id;
  if (!owner) throw new Error('Entre com conexão antes de registrar trabalhos offline.');
  if (arquivo && !tipoAnexo(arquivo).startsWith('image/')) throw new Error('Selecione uma foto.');
  const agora = new Date();
  const conta = String(owner);
  if (trabalho) {
    const chaveLocal = trabalho.chaveLocal || 'servidor-' + trabalho.id;
    const finalizadoEm = new Date(Math.max(agora, new Date(trabalho.iniciadoEm))).toISOString();
    const criar = trabalho.chaveLocal ? null : {
      idServidor: trabalho.id, iniciadoEm: trabalho.iniciadoEm, pecaId: trabalho.pecaId, projetoId: trabalho.projetoId,
      pecaNome: trabalho.pecaNome, descricao: trabalho.descricao, antesId: trabalho.antesId,
    };
    await alterarTrabalho(conta, chaveLocal, criar, (atual) => atual.finalizadoEm ? null :
      { finalizadoEm, arquivoDepois: arquivo, chaveDepois: chave, erro: '' });
  } else {
    await alterarTrabalho(conta, chave, {}, { pecaId: peca.id, projetoId: peca.projetoId, pecaNome: peca.nome,
      descricao: descricao.trim(), iniciadoEm: agora.toISOString(), arquivoAntes: arquivo, erro: '' });
  }
  window.dispatchEvent(new Event(eventoTrabalhosLocais));
}

async function enviarTrabalho(trabalho, requisitar) {
  const { conta, chave } = trabalho;
  const salvar = (alteracoes) => alterarTrabalho(conta, chave, null, alteracoes);
  const enviarFoto = async (arquivo, fase, horario, chaveEnvio) => {
    const foto = await enviarAnexo(arquivo, { data: diaLocal.format(new Date(horario)), fase,
      pecaId: trabalho.pecaId, projetoId: trabalho.projetoId }, { current: null }, { requisitar, chaveEnvio });
    if (String(sessao.obter()?.usuario.id) === conta) {
      await guardarLocal('leituras', { conta, chave: `/api/anexos/${foto.id}/arquivo`, dados: arquivo }).catch(() => {});
    }
    return foto.id;
  };
  if (!trabalho.idServidor) {
    const antesId = trabalho.arquivoAntes
      ? await enviarFoto(trabalho.arquivoAntes, 'ANTES', trabalho.iniciadoEm, chave) : trabalho.antesId;
    if (trabalho.arquivoAntes) await salvar({ antesId, arquivoAntes: null });
    const registro = await requisitar('/trabalhos', { method: 'POST', body: {
      pecaId: trabalho.pecaId, descricao: trabalho.descricao, antesId, chave, iniciadoEm: trabalho.iniciadoEm,
    } });
    await salvar({ idServidor: registro.id, erro: '' });
  }
  const atual = await lerLocal('trabalhos', conta, chave);
  if (atual.finalizadoEm && !atual.enviadoFim) {
    const depoisId = atual.arquivoDepois
      ? await enviarFoto(atual.arquivoDepois, 'DEPOIS', atual.finalizadoEm, atual.chaveDepois) : atual.depoisId;
    if (atual.arquivoDepois) await salvar({ depoisId, arquivoDepois: null });
    await requisitar(`/trabalhos/${atual.idServidor}/finalizar`, { method: 'POST', body: { depoisId, finalizadoEm: atual.finalizadoEm } });
    await salvar({ enviadoFim: true, erro: '' });
  }
}

async function enviarPendencias(owner, repetir) {
  const podeEnviar = () => navigator.onLine && sessao.obter()?.usuario.id === owner && sessao.obter()?.token;
  const requisitar = (rota, opcoes) => api(rota, { ...opcoes, contaEsperada: owner });
  let enviados = 0;
  if (!podeEnviar()) return enviados;
  const pendentes = (await trabalhosLocais(owner)).filter(trabalhoPendente)
    .sort((a, b) => a.iniciadoEm.localeCompare(b.iniciadoEm));
  for (const trabalho of pendentes) {
    if (!podeEnviar()) break;
    if (trabalho.erro && !repetir) continue;
    try {
      await enviarTrabalho(trabalho, requisitar);
      enviados++;
    } catch (erro) {
      if (erro.status === 401) break;
      const permanente = erro.status >= 400 && erro.status < 500;
      await alterarTrabalho(trabalho.conta, trabalho.chave, null, {
        erro: permanente ? erro.message : '',
      });
      if (!permanente) break;
    }
  }
  return enviados;
}

export function sincronizarTrabalhos(owner, repetir = false) {
  const anterior = sincronizacoes.get(owner);
  if (anterior && (!repetir || anterior.repetir)) return anterior.tarefa;
  const enviar = () => navigator.locks
    ? navigator.locks.request('ronca-trabalhos-' + owner, () => enviarPendencias(owner, repetir))
    : enviarPendencias(owner, repetir);
  const tarefa = (anterior ? anterior.tarefa.catch(() => {}).then(enviar) : enviar()).finally(() => {
    if (sincronizacoes.get(owner)?.tarefa === tarefa) sincronizacoes.delete(owner);
  });
  sincronizacoes.set(owner, { repetir, tarefa });
  return tarefa;
}
