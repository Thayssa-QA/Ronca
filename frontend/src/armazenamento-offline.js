let abertura;

function bancoLocal() {
  abertura ??= new Promise((resolve, reject) => {
    const pedido = indexedDB.open('ronca-offline', 1);
    pedido.onupgradeneeded = () => {
      for (const nome of ['leituras', 'trabalhos']) {
        const loja = pedido.result.createObjectStore(nome, { keyPath: ['conta', 'chave'] });
        loja.createIndex('conta', 'conta');
      }
    };
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
  return abertura;
}

async function acessar(nome, modo, executar) {
  const db = await bancoLocal();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(nome, modo);
    const resultado = executar(tx.objectStore(nome));
    tx.oncomplete = () => resolve(resultado?.result);
    tx.onabort = () => reject(tx.error || new Error('O navegador não conseguiu salvar os dados locais.'));
  });
}

export const lerLocal = (loja, conta, chave) => acessar(loja, 'readonly', (dados) => dados.get([conta, chave]));
export const guardarLocal = (loja, registro) => acessar(loja, 'readwrite', (dados) => dados.put(registro));
export const listarLocais = (loja, conta) => acessar(loja, 'readonly', (dados) => dados.index('conta').getAll(conta));
export const removerLeitura = (conta, chave) => acessar('leituras', 'readwrite', (dados) => dados.delete([conta, chave]));

export function limparLeituras(conta) {
  return acessar('leituras', 'readwrite', (dados) => {
    const pedido = dados.index('conta').openKeyCursor(conta);
    pedido.onsuccess = () => {
      const item = pedido.result;
      if (!item) return;
      dados.delete(item.primaryKey);
      item.continue();
    };
  });
}

export function alterarTrabalho(conta, chave, criar, alteracoes) {
  return acessar('trabalhos', 'readwrite', (dados) => {
    const pedido = dados.get([conta, chave]);
    pedido.onsuccess = () => {
      const atual = pedido.result || criar;
      if (!atual) return;
      const novosCampos = typeof alteracoes === 'function' ? alteracoes(atual) : alteracoes;
      if (!novosCampos) return;
      dados.put({ ...atual, ...novosCampos, conta, chave });
    };
  });
}
