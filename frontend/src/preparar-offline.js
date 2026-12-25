import { api, listarTodos, query } from './api.js';
import { guardarLocal } from './armazenamento-offline.js';
import { precarregarFotosRecentes } from './fotos-trabalho.js';

const listas = ['pecas', 'projetos', 'veiculos', 'produtos', 'ferramentas', 'movimentacoes', 'atividades',
  'despesas', 'fornecedores', 'categorias-pecas', 'categorias-produtos', 'categorias-ferramentas',
  'categorias-despesas', 'tipos-servicos'];

export async function prepararOffline(owner, signal) {
  const requisitar = (rota) => () => api(rota, { signal, contaEsperada: owner });
  const guardarLista = (recurso, filtros, chave) => async () => {
    const itens = await listarTodos(recurso, filtros, signal, owner);
    signal.throwIfAborted();
    await guardarLocal('leituras', { conta: String(owner), chave, dados: itens });
  };
  const tarefas = [
    guardarLista('trabalhos', { emAndamento: true }, 'trabalhos-abertos'),
    guardarLista('produtos', {}, 'produtos:'),
    () => listarTodos('categorias-produtos', {}, signal, owner),
    async () => {
      const { itens } = await requisitar('/trabalhos?emAndamento=false&tamanho=12')();
      if (!signal.aborted) precarregarFotosRecentes(itens);
    },
    requisitar('/dashboard'),
    ...listas.map((rota) => requisitar('/' + rota + query({ tamanho: 12 }))),
    ...listas.filter((rota) => rota !== 'categorias-produtos' &&
      (rota.startsWith('categorias-') || rota === 'tipos-servicos' || rota === 'fornecedores'))
      .map((rota) => requisitar('/' + rota + query({ tamanho: 100 }))),
  ];
  for (let i = 0; i < tarefas.length && !signal.aborted && navigator.onLine; i += 3) {
    await Promise.allSettled(tarefas.slice(i, i + 3).map((tarefa) => tarefa()));
  }
}
