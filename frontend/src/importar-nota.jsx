import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { normalizarUnidade } from '../../shared/unidades.js';
import { api } from './api.js';
import { CampoData } from './campo-data.jsx';
import { Carregando, Dialogo, Falha, Selecao, SelecaoUnidade, opcoesRegistro, useListas } from './ui.jsx';
import { preencherVinculosUnicos } from './vinculos.js';

export const tiposImportacao = [
  { id: 'ferramentas', nome: 'Ferramenta' },
  { id: 'pecas', nome: 'Peça' },
  { id: 'produtos', nome: 'Produto de estoque' },
];

const limiteImportacao = 50;
const origens = ['projetos', ...tiposImportacao.map(({ id }) => 'categorias-' + id)];
const aceitar = '.xml,.pdf,.jpg,.jpeg,.png,.webp';

function CampoNota({ nome, item, chave, mudar, tipo = 'text', requerido = true, min, max, passo, largo }) {
  return <label className={largo ? 'campo campo-largo' : 'campo'}><span>{nome}</span>
    <input type={tipo} value={item[chave]} required={requerido} min={min} max={max} step={passo}
      maxLength={tipo === 'text' ? 255 : undefined} inputMode={tipo === 'number' ? 'decimal' : undefined}
      onChange={(e) => mudar(chave, e.target.value)} /></label>;
}

function ItemNota({ item, indice, listas, aoMudar, remover }) {
  const campo = { item, mudar: aoMudar };
  const ferramenta = item.tipo === 'ferramentas';
  const origem = 'categorias-' + item.tipo;
  return <fieldset className="item-nota" aria-label={`Item ${indice + 1}`}>
    <legend>Item {indice + 1}</legend>
    <div className="item-nota-cabecalho">
      <Selecao label="Tipo de cadastro" valor={item.tipo} aoMudar={(v) => aoMudar('tipo', v)} opcoes={tiposImportacao} requerido />
      <button className="botao icone simples" type="button" onClick={remover} aria-label={`Remover item ${indice + 1}`}>
        <Trash2 size={17} /></button>
    </div>
    <div className="grade-formulario">
      <CampoNota {...campo} chave="nome" nome="Nome" largo />
      <CampoNota {...campo} chave="marca" nome="Marca" requerido={false} />
      <CampoData label="Data da compra" valor={item.dataCompra} aoMudar={(v) => aoMudar('dataCompra', v)} requerido />
      <CampoNota {...campo} chave="quantidade" nome={item.tipo === 'produtos' ? 'Quantidade comprada' : 'Quantidade'}
        tipo="number" min={ferramenta ? '1' : '0.0001'}
        passo={ferramenta ? '1' : '0.0001'} max={ferramenta ? '2147483647' : '999999999999.9999'} />
      <CampoNota {...campo} chave="valorUnitario" nome="Valor unitário (R$)" tipo="number" min="0" passo="0.01" max="99999999999999.99" />
      <Selecao label="Categoria" valor={item.categoriaId} aoMudar={(v) => aoMudar('categoriaId', v)}
        opcoes={opcoesRegistro(origem, listas[origem])} vazio="Selecione" requerido />
      {item.tipo === 'produtos' && <>
        <SelecaoUnidade valor={item.unidade} aoMudar={(v) => aoMudar('unidade', v)} />
        <CampoNota {...campo} chave="quantidadePorUnidade" nome="Conteúdo por embalagem" tipo="number"
          requerido={false} min="0.0001" passo="0.0001" max="999999999999.9999" />
      </>}
      {item.tipo === 'pecas' && <>
        <CampoNota {...campo} chave="codigo" nome="Código da peça" requerido={false} />
        <Selecao label="Projeto" valor={item.projetoId} aoMudar={(v) => aoMudar('projetoId', v)}
          opcoes={opcoesRegistro('projetos', listas.projetos)} vazio="Selecione" requerido />
      </>}
    </div>
  </fieldset>;
}

export function ImportarNota({ rota, projetoId, aoFechar, aoSalvar }) {
  const [arquivo, setArquivo] = useState(null);
  const [leitura, setLeitura] = useState(null);
  const [rascunhos, setItens] = useState([]);
  const [progresso, setProgresso] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const trabalho = useRef(null);
  const envio = useRef(null);
  const sequencia = useRef(0);
  const { listas, carregando, erro: erroListas } = useListas(origens);
  const itens = rascunhos.map((item) => item.tipo === 'pecas' ? preencherVinculosUnicos(item, listas) : item);

  useEffect(() => () => trabalho.current?.abort(), []);

  function novoItem(dados = {}) {
    return { nome: '', marca: '', dataCompra: leitura?.dataCompra || '', quantidade: '', valorUnitario: '',
      codigo: '', quantidadePorUnidade: '', ...dados, unidade: normalizarUnidade(dados.unidade),
      tipo: rota, projetoId: projetoId || undefined, categoriaId: '', linha: ++sequencia.current };
  }

  async function ler(arquivoNota) {
    if (!arquivoNota) return;
    setErro('');
    setProgresso('Abrindo a nota fiscal…');
    const controle = new AbortController();
    trabalho.current = controle;
    const temporizador = setTimeout(() => {
      controle.abort();
      setErro('A leitura demorou demais. Tente o XML ou uma imagem mais nítida.');
      setProgresso('');
    }, 180000);
    controle.signal.addEventListener('abort', () => clearTimeout(temporizador), { once: true });
    try {
      const { lerNota } = await import('./ler-nota.js');
      const resultado = await lerNota(arquivoNota, { progresso: setProgresso, signal: controle.signal });
      if (controle.signal.aborted) return;
      if (resultado.itens.length > 200) throw new Error('A nota contém mais de 200 itens. Separe o documento em lotes menores.');
      setLeitura(resultado);
      setItens(resultado.itens.map(novoItem));
    } catch (e) {
      if (!controle.signal.aborted) setErro(e instanceof Error ? e.message : 'Não foi possível ler a nota fiscal.');
    } finally {
      clearTimeout(temporizador);
      if (!controle.signal.aborted) setProgresso('');
      if (trabalho.current === controle) trabalho.current = null;
    }
  }

  function cancelarLeitura() {
    trabalho.current?.abort();
    trabalho.current = null;
    setProgresso('');
  }

  function escolher(arquivoNota) {
    setArquivo(arquivoNota);
    setLeitura(null);
    setItens([]);
    void ler(arquivoNota);
  }

  function mudarItem(linha, chave, valor) {
    setItens((atuais) => atuais.map((item) => {
      if (item.linha !== linha) return item;
      if (chave === 'tipo') return { ...item, tipo: valor, categoriaId: '' };
      return { ...item, [chave]: valor };
    }));
  }

  async function salvar(evento) {
    evento.preventDefault();
    if (salvando || !itens.length || itens.length > limiteImportacao) return;
    const body = { itens: itens.map(({ linha, quantidadePorUnidade, ...item }) => item.tipo === 'produtos' && quantidadePorUnidade
      ? { ...item, quantidadePorUnidade } : item) };
    const conteudo = JSON.stringify(body);
    if (envio.current?.conteudo !== conteudo) envio.current = { conteudo, chave: crypto.randomUUID() };
    setSalvando(true);
    setErro('');
    try {
      const { registros } = await api('/importacoes/notas', { method: 'POST', body, chave: envio.current.chave });
      aoSalvar(registros.length);
    } catch (e) {
      setErro(e.message);
    } finally { setSalvando(false); }
  }

  return <Dialogo titulo="Importar nota fiscal" texto="O documento é lido neste navegador. O Ronca grava os itens após a sua confirmação."
    aoFechar={() => { if (!salvando) { cancelarLeitura(); aoFechar(); } }} largo>
    <form className="formulario formulario-nota" onSubmit={salvar}>
      <label className="campo"><span>Arquivo da nota ou do comprovante</span>
        <input type="file" accept={aceitar} disabled={Boolean(progresso) || salvando}
          onChange={(e) => { const escolhido = e.target.files[0]; e.target.value = ''; if (escolhido) escolher(escolhido); }} />
      </label>
      <p className="secundario nota-texto">{arquivo ? arquivo.name : 'XML de NF-e/NFC-e, PDF, JPG, PNG ou WebP. Até 15 MB e 10 páginas por PDF.'}</p>
      {progresso && <div className="nota-progresso"><Carregando texto={progresso} />
        <button className="botao" type="button" onClick={cancelarLeitura}>Cancelar leitura</button></div>}
      <Falha mensagem={erro || erroListas} />
      {!progresso && leitura && <>
        <p className="nota-texto">{leitura.itens.length
          ? 'Confira os campos, escolha o tipo e a categoria de cada item e remova as linhas que não deseja cadastrar.'
          : 'A leitura terminou sem identificar linhas de produtos. Consulte o texto reconhecido e adicione os itens que deseja cadastrar.'}</p>
        {itens.some(({ dataCompra }) => !dataCompra) && <p className="secundario nota-texto">Preencha a data da compra nos itens em que ela ficou em branco.</p>}
        {leitura.texto && <details className="texto-nota"><summary>Texto da nota</summary><pre>{leitura.texto}</pre></details>}
        {carregando && <Carregando texto="Carregando categorias e projetos…" />}
        <fieldset className="campos-nota" disabled={salvando}>
          {itens.map((item, indice) => <ItemNota key={item.linha} item={item} indice={indice} listas={listas}
            aoMudar={(chave, valor) => mudarItem(item.linha, chave, valor)}
            remover={() => setItens((atuais) => atuais.filter(({ linha }) => linha !== item.linha))} />)}
          <div><button className="botao" type="button" disabled={itens.length >= limiteImportacao}
            onClick={() => { const item = novoItem(); setItens((atuais) => [...atuais, item]); }}>
            <Plus size={16} />Adicionar item</button></div>
        </fieldset>
        {itens.length > limiteImportacao && <Falha mensagem={`Mantenha até ${limiteImportacao} itens para salvar este lote.`} />}
        <div className="rodape-formulario nota-rodape">
          <button className="botao primario" type="submit" disabled={salvando || carregando || Boolean(erroListas) || !itens.length || itens.length > limiteImportacao}>
            {salvando ? 'Salvando…' : `Criar ${itens.length} ${itens.length === 1 ? 'item' : 'itens'}`}</button>
        </div>
      </>}
    </form>
  </Dialogo>;
}
