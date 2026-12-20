import React, { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api, numero } from './api.js';
import { Falha, Selecao, opcoesRegistro } from './ui.jsx';

export function CampoProdutosUtilizados({ label, usos, produtos, aoMudar }) {
  const disponiveis = produtos.filter((p) => !usos.some((uso) => uso.produtoId === p.id));
  return <fieldset className="campo campo-largo produtos-atividade">
    <legend>{label}</legend>
    {disponiveis.length > 0 && usos.length < 100 && <Selecao label="Adicionar produto" valor="" vazio="Selecione"
      opcoes={opcoesRegistro('produtos', disponiveis)}
      aoMudar={(id) => { if (id) aoMudar([...usos, { produtoId: Number(id), quantidade: '' }]); }} />}
    {produtos.length === 0 && <span className="secundario">Nenhum produto cadastrado no estoque.</span>}
    {usos.map(({ produtoId, quantidade }) => {
      const produto = produtos.find((p) => p.id === produtoId);
      const nome = produto?.nome || `Produto #${produtoId}`;
      return <div className="produto-atividade" key={produtoId}>
        <div><strong>{nome}</strong>{produto && <small>1 unidade de estoque = {produto.unidade}</small>}</div>
        <label className="campo"><span>Quantidade utilizada</span>
          <input type="number" inputMode="decimal" min="0.0001" step="0.0001" required value={quantidade}
            aria-label={`Quantidade utilizada de ${nome}`}
            onChange={(e) => aoMudar(usos.map((uso) => uso.produtoId === produtoId ? { ...uso, quantidade: e.target.value } : uso))} />
        </label>
        <button type="button" className="botao icone simples perigo" aria-label={`Remover ${nome}`}
          onClick={() => aoMudar(usos.filter((uso) => uso.produtoId !== produtoId))}><Trash2 size={16} /></button>
      </div>;
    })}
    {produtos.length > 0 && <small className="secundario">Para dar baixa, use o botão nos detalhes da atividade após salvar.</small>}
  </fieldset>;
}

export function BaixaProdutosUtilizados({ atividade, produtos, aoBaixar }) {
  const [baixando, setBaixando] = useState(null);
  const [erro, setErro] = useState('');
  const chaves = useRef(new Map());

  async function baixar({ produtoId, quantidadePendente }) {
    if (baixando !== null) return;
    const pedido = `${produtoId}-${quantidadePendente}`;
    if (!chaves.current.has(pedido)) {
      chaves.current.set(pedido, Array.from(crypto.getRandomValues(new Uint8Array(16)),
        (byte) => byte.toString(16).padStart(2, '0')).join(''));
    }
    setBaixando(produtoId);
    setErro('');
    try {
      await api(`/atividades/${atividade.id}/baixa-estoque`, { method: 'POST', chave: chaves.current.get(pedido),
        body: { produtoId, quantidade: quantidadePendente } });
      chaves.current.delete(pedido);
      aoBaixar();
    } catch (e) { setErro(e.message); }
    finally { setBaixando(null); }
  }

  return <>
    {!atividade.produtosUtilizados?.length && '—'}
    {atividade.produtosUtilizados?.map((uso) => {
      const produto = produtos.find((p) => p.id === uso.produtoId);
      const nome = produto?.nome || `Produto #${uso.produtoId}`;
      const pendente = Number(uso.quantidadePendente);
      return <div className="produto-atividade" key={uso.produtoId}>
        <div><strong>{nome}</strong>{produto && <small>1 unidade de estoque = {produto.unidade}</small>}</div>
        <div>
          <small>Quantidade utilizada {numero(uso.quantidade)}</small>
          <small>Quantidade baixada {numero(uso.quantidadeBaixada)}</small>
        </div>
        {pendente > 0 && <button type="button" className="botao" disabled={baixando !== null}
          aria-label={`Baixar do estoque ${numero(pendente)} de ${nome}`} onClick={() => baixar(uso)}>
          {baixando === uso.produtoId ? 'Baixando…' : `Baixar do estoque (${numero(pendente)})`}
        </button>}
      </div>;
    })}
    <Falha mensagem={erro} />
  </>;
}
