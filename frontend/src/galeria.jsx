import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, Image, ImagePlus, Images, Trash2 } from 'lucide-react';
import { api, baixar, dataBr, hoje, query } from './api.js';
import { CampoData } from './campo-data.jsx';
import { fases, rotulo } from './modelos.js';
import { Cabecalho, Carregando, Dialogo, Etiqueta, Falha, Paginas, Selecao, Vazio, opcoes, opcoesRegistro, useArquivo, useDados, useListas } from './ui.jsx';
import { preencherVinculosUnicos, projetosDoVeiculo } from './vinculos.js';

const origem = {
  veiculoId: ['veiculos', 'Veículo'], projetoId: ['projetos', 'Projeto'], pecaId: ['pecas', 'Peça'], etapaId: ['etapas', 'Etapa'],
  atividadeId: ['atividades', 'Atividade do diário'], despesaId: ['despesas', 'Comprovante da despesa'],
};

function SelecionarVinculo({ campo, valor, valores, listas, aoMudar, requerido }) {
  const [rota, titulo] = origem[campo];
  const candidatos = campo === 'projetoId' ? projetosDoVeiculo(listas.projetos, valores.veiculoId) : listas[rota] || [];
  const itens = candidatos.filter((i) => (!valores.projetoId || !i.projetoId || String(i.projetoId) === String(valores.projetoId))
    && (campo !== 'etapaId' || !valores.pecaId || String(i.pecaId) === String(valores.pecaId)));
  return <Selecao label={titulo} valor={valor} aoMudar={aoMudar} requerido={requerido} opcoes={opcoesRegistro(rota, itens)}
    vazio={requerido ? 'Selecione' : 'Todos / sem vínculo'} />;
}

export function Galeria({ parametros, revisao, atualizar, notificar }) {
  const [filtros, setFiltros] = useState(parametros);
  const [pagina, setPagina] = useState(0);
  const [enviar, setEnviar] = useState(false);
  const [aberto, setAberto] = useState(null);
  const [comparar, setComparar] = useState(false);
  const { listas, erro: erroListas } = useListas(Object.values(origem).map(([rota]) => rota), revisao);
  const { dados, erro, carregando } = useDados('/anexos' + query({ ...filtros, pagina, tamanho: 12 }), revisao);

  function filtrar(campo, valor) {
    setPagina(0);
    setFiltros((atual) => {
      const novos = { ...atual, [campo]: valor };
      if (campo === 'projetoId') Object.keys(origem).filter((c) => !['projetoId', 'veiculoId'].includes(c)).forEach((c) => delete novos[c]);
      if (campo === 'veiculoId') Object.keys(origem).filter((c) => c !== 'veiculoId').forEach((c) => delete novos[c]);
      if (campo === 'pecaId') delete novos.etapaId;
      return novos;
    });
  }

  return <>
    <Cabecalho titulo="Galeria de evolução" descricao="Acompanhe os registros fotográficos e os documentos das restaurações.">
      <button type="button" className="botao" onClick={() => setComparar(true)}><Images size={18} />Comparar fotos</button>
      <button type="button" className="botao primario" onClick={() => setEnviar(true)}><ImagePlus size={18} />Adicionar anexo</button>
    </Cabecalho>
    <div className="filtros-painel filtros-linha">
      {['veiculoId', 'projetoId', 'pecaId', 'etapaId'].map((c) => <SelecionarVinculo key={c} campo={c} valor={filtros[c]} valores={filtros} listas={listas}
        aoMudar={(v) => filtrar(c, v)} />)}
      <Selecao label="Fase" valor={filtros.fase} aoMudar={(v) => filtrar('fase', v)} vazio="Todas" opcoes={opcoes(fases)} />
      {[['de', 'De'], ['ate', 'Até']].map(([c, label]) =>
        <CampoData key={c} label={label} valor={filtros[c]} aoMudar={(v) => filtrar(c, v)} />)}
      {Object.values(filtros).some(Boolean) && <button className="botao simples" type="button" onClick={() => { setFiltros({}); setPagina(0); }}>Limpar filtros</button>}
    </div>
    <Falha mensagem={erro || erroListas} />
    {carregando ? <Carregando /> : dados?.itens.length ? <>
      <div className="grade-galeria">{dados.itens.map((anexo) => <AnexoCard key={anexo.id} anexo={anexo} listas={listas} aoAbrir={() => setAberto(anexo)} />)}</div>
      <Paginas pagina={pagina} tamanho={12} total={dados.total} aoMudar={setPagina} />
    </> : !erro && <Vazio icone={Image} titulo="Nenhum anexo encontrado" detalhe="Adicione fotos, comprovantes ou manuais vinculados a um projeto." />}
    {enviar && <Upload listas={listas} erroListas={erroListas} iniciais={filtros} aoFechar={() => setEnviar(false)} aoSalvar={() => {
      setEnviar(false); atualizar(); setPagina(0); notificar('Anexo enviado.');
    }} />}
    {aberto && <AbrirAnexo anexo={aberto} aoFechar={() => setAberto(null)} aoExcluir={() => {
      setAberto(null); atualizar(); setPagina(0); notificar('Anexo arquivado.');
    }} />}
    {comparar && <Comparacao filtros={filtros} aoFechar={() => setComparar(false)} />}
  </>;
}

function AnexoCard({ anexo, listas, aoAbrir }) {
  const foto = anexo.tipo.startsWith('image/');
  const link = useArquivo(foto ? anexo.id : null);
  const projeto = listas.projetos?.find((p) => p.id === anexo.projetoId);
  const peca = listas.pecas?.find((p) => p.id === anexo.pecaId);
  return <button type="button" className="anexo-card cartao" onClick={aoAbrir}>
    <div className="anexo-imagem">{link ? <img src={link} alt={anexo.nome} loading="lazy" /> : foto ? <Image size={32} /> : <FileText size={32} />}
      <Etiqueta valor={anexo.fase} /></div>
    <div className="anexo-rodape"><strong>{anexo.nome}</strong><small>{projeto?.nome || 'Projeto'}{peca && ` · ${peca.nome}`}</small>
      <time dateTime={anexo.data}>{dataBr(anexo.data)}</time></div>
  </button>;
}

function tipoPelaExtensao(nome) {
  const ext = nome.split('.').at(-1).toLowerCase();
  return { pdf: 'application/pdf', jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png',
    gif: 'image/gif', webp: 'image/webp' }[ext] || 'application/octet-stream';
}

function Upload({ listas, erroListas, iniciais, aoFechar, aoSalvar }) {
  const [arquivo, setArquivo] = useState(null);
  const envioAtual = useRef(null);
  const [rascunho, setValores] = useState(() => ({ data: hoje(), projetoId: undefined, ...iniciais, fase: iniciais.fase || 'GERAL' }));
  const valores = preencherVinculosUnicos(rascunho, listas);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  function mudar(c, v) {
    setValores((a) => {
      const n = { ...a, [c]: v };
      if (c === 'projetoId') Object.keys(origem).filter((k) => !['projetoId', 'veiculoId'].includes(k)).forEach((k) => delete n[k]);
      if (c === 'pecaId') delete n.etapaId;
      return n;
    });
  }
  async function salvar(e) {
    e.preventDefault();
    setErro('');
    if (!arquivo || arquivo.size > 20 * 1024 * 1024) { setErro('Selecione um arquivo de até 20 MB.'); return; }
    setEnviando(true);
    try {
      const dados = { nome: valores.nome || null, data: valores.data, fase: valores.fase };
      Object.keys(origem).filter((c) => c !== 'veiculoId').forEach((c) => { if (valores[c]) dados[c] = Number(valores[c]); });
      const { armazenamento } = await api('/auth/configuracao');
      if (armazenamento === 'supabase') {
        const tipo = arquivo.type || tipoPelaExtensao(arquivo.name);
        const metadados = { ...dados, nome: dados.nome || arquivo.name, tamanho: arquivo.size, tipo };
        const descricao = JSON.stringify(metadados);
        if (envioAtual.current?.arquivo !== arquivo || envioAtual.current?.descricao !== descricao) {
          const autorizacao = await api('/anexos/envios', { method: 'POST', body: metadados });
          envioAtual.current = { ...autorizacao, arquivo, descricao, enviado: false };
        }
        const envio = envioAtual.current;
        if (!envio.enviado) {
          const resposta = await fetch(envio.url, {
            method: 'PUT', body: arquivo, headers: { 'Content-Type': tipo, 'x-upsert': 'false' },
          });
          const erroEnvio = resposta.ok ? null : await resposta.json().catch(() => ({}));
          const existe = /already exists|duplicate/i.test(erroEnvio?.message || erroEnvio?.error || '');
          if (!resposta.ok && !existe) {
            envioAtual.current = null;
            throw new Error('O armazenamento não recebeu o arquivo. Verifique o formato e tente novamente.');
          }
          envio.enviado = true;
        }
        await api('/anexos', { method: 'POST', body: { ticket: envio.ticket } });
      } else {
        const body = new FormData();
        body.append('dados', new Blob([JSON.stringify(dados)], { type: 'application/json' }));
        body.append('arquivo', arquivo);
        await api('/anexos', { method: 'POST', body });
      }
      aoSalvar();
    } catch (e) { setErro(e.message); }
    finally { setEnviando(false); }
  }
  return <Dialogo titulo="Adicionar anexo" texto="Fotos JPEG, PNG, WebP ou GIF e documentos PDF, com até 20 MB." aoFechar={aoFechar} largo>
    <form className="formulario" onSubmit={salvar}>
      <Falha mensagem={erro || erroListas} />
      <div className="grade-formulario">
        <label className="campo campo-largo upload-campo"><span>Arquivo</span><input type="file" required
          accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" onChange={(e) => setArquivo(e.target.files[0] || null)} /></label>
        <label className="campo"><span>Nome de exibição</span><input type="text" placeholder={arquivo?.name || 'Opcional'} maxLength={255}
          value={valores.nome || ''} onChange={(e) => mudar('nome', e.target.value)} /></label>
        <Selecao label="Fase" valor={valores.fase} aoMudar={(v) => mudar('fase', v)} opcoes={opcoes(fases)} />
        {Object.keys(origem).filter((c) => c !== 'veiculoId').map((c) => <SelecionarVinculo key={c} campo={c} valor={valores[c]} valores={valores} listas={listas}
          requerido={c === 'projetoId'} aoMudar={(v) => mudar(c, v)} />)}
        <CampoData label="Data" valor={valores.data} aoMudar={(v) => mudar('data', v)} requerido />
      </div>
      <div className="rodape-formulario"><button className="botao" type="button" onClick={aoFechar}>Cancelar</button>
        <button className="botao primario" type="submit" disabled={enviando || Boolean(erroListas)}>{enviando ? 'Enviando…' : 'Enviar anexo'}</button></div>
    </form>
  </Dialogo>;
}

function AbrirAnexo({ anexo, aoFechar, aoExcluir }) {
  const foto = anexo.tipo.startsWith('image/');
  const url = useArquivo(foto ? anexo.id : null);
  const [erro, setErro] = useState('');
  const [agindo, setAgindo] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  async function operar(excluir) {
    setAgindo(true);
    setErro('');
    try {
      if (excluir) { await api(`/anexos/${anexo.id}`, { method: 'DELETE' }); aoExcluir(); }
      else baixar(await api(`/anexos/${anexo.id}/arquivo`, { arquivo: true }), anexo.nome);
    } catch (e) { setErro(e.message); }
    finally { setAgindo(false); }
  }
  return <Dialogo titulo={anexo.nome} texto={`${rotulo(anexo.fase)} · ${dataBr(anexo.data)}`} aoFechar={aoFechar} largo>
    <div className="formulario">
      {foto ? url ? <img className="foto-aberta" src={url} alt={anexo.nome} /> : <Carregando texto="Carregando foto…" /> : <FileText size={54} />}
      <Falha mensagem={erro} />
      {confirmar && <p role="status">Arquivar este anexo?</p>}
      <div className="rodape-formulario">
        <button type="button" className="botao perigo" disabled={agindo} onClick={() => confirmar ? operar(true) : setConfirmar(true)}>
          <Trash2 size={16} />{confirmar ? 'Confirmar arquivamento' : 'Arquivar'}</button>
        <button type="button" className="botao primario" disabled={agindo} onClick={() => operar(false)}><Download size={16} />Baixar</button>
      </div>
    </div>
  </Dialogo>;
}

function Comparacao({ filtros, aoFechar }) {
  const [projetoId, setProjeto] = useState(filtros.projetoId || '');
  const [pecaId, setPeca] = useState(filtros.pecaId || '');
  const [atual, setAtual] = useState({});
  const [mistura, setMistura] = useState(50);
  const base = { projetoId, pecaId, veiculoId: filtros.veiculoId, tamanho: 100 };
  const { dados: antes, erro: erroAntes, carregando: carregandoAntes } = useDados('/anexos' + query({ ...base, fase: 'ANTES' }));
  const { dados: depois, erro: erroDepois, carregando: carregandoDepois } = useDados('/anexos' + query({ ...base, fase: 'DEPOIS' }));
  const { listas, erro: erroListas } = useListas(['projetos', 'pecas']);
  const fAntes = atual.antes || antes?.itens[0]?.id;
  const fDepois = atual.depois || depois?.itens[0]?.id;
  const uAntes = useArquivo(fAntes);
  const uDepois = useArquivo(fDepois);
  useEffect(() => { setAtual({}); }, [projetoId, pecaId]);
  return <Dialogo titulo="Comparar antes e depois" aoFechar={aoFechar} largo>
    <div className="formulario">
      <Falha mensagem={erroAntes || erroDepois || erroListas} />
      <div className="grade-formulario">
        <SelecionarVinculo campo="projetoId" valor={projetoId} valores={{ projetoId, veiculoId: filtros.veiculoId }} listas={listas}
          aoMudar={(v) => { setProjeto(v); setPeca(''); }} />
        <SelecionarVinculo campo="pecaId" valor={pecaId} valores={{ projetoId }} listas={listas} aoMudar={setPeca} />
        <Selecao label="Antes" valor={fAntes} aoMudar={(id) => setAtual({ ...atual, antes: id })} vazio={fAntes ? undefined : 'Nenhuma foto'}
          opcoes={opcoesRegistro('anexos', antes?.itens)} />
        <Selecao label="Depois" valor={fDepois} aoMudar={(id) => setAtual({ ...atual, depois: id })} vazio={fDepois ? undefined : 'Nenhuma foto'}
          opcoes={opcoesRegistro('anexos', depois?.itens)} />
      </div>
      {carregandoAntes || carregandoDepois ? <Carregando /> : fAntes && fDepois ?
        <><div className="comparacao">
          {uAntes && <img src={uAntes} alt="Antes da restauração" />}
          {uDepois && <img src={uDepois} alt="Depois da restauração" style={{ clipPath: `inset(0 0 0 ${mistura}%)` }} />}
          <span className="divisor-foto" style={{ left: mistura + '%' }} /><span className="legenda-foto esquerda">Antes</span>
          <span className="legenda-foto direita">Depois</span>
        </div><label className="campo"><span>Posição da divisão</span>
          <input type="range" min="0" max="100" value={mistura} onChange={(e) => setMistura(Number(e.target.value))} /></label></>
        : <Vazio icone={Images} titulo="Comparação indisponível" detalhe="Adicione uma fotografia na fase Antes e outra na fase Depois." />}
    </div>
  </Dialogo>;
}
