import React, { useRef, useState } from 'react';
import { Download, FileText, Image, ImagePlus, Images, Trash2, X } from 'lucide-react';
import { api, baixar, dataBr, hoje, query } from './api.js';
import { EscolherArquivos } from './campo-arquivos.jsx';
import { CampoData } from './campo-data.jsx';
import { enviarAnexo, tipoAnexo } from './envio-anexo.js';
import { carregarFotoOriginal, carregarMiniatura } from './fotos-trabalho.js';
import { fases, rotulo } from './modelos.js';
import { Cabecalho, Carregando, Dialogo, Etiqueta, Falha, Paginas, Selecao, Vazio, opcoes, opcoesRegistro, useArquivo, useDados, useListas, usePertoDaTela } from './ui.jsx';

const origem = {
  veiculoId: ['veiculos', 'Veículo'], projetoId: ['projetos', 'Projeto'], pecaId: ['pecas', 'Peça'], etapaId: ['etapas', 'Etapa'],
  atividadeId: ['atividades', 'Atividade do diário'], despesaId: ['despesas', 'Comprovante da despesa'],
};

function mudarVinculo(valores, campo, valor) {
  const novos = { ...valores, [campo]: valor };
  if (campo === 'veiculoId' || campo === 'projetoId') {
    for (const chave of Object.keys(origem)) {
      if (chave !== 'veiculoId' && chave !== campo) delete novos[chave];
    }
  }
  if (campo === 'pecaId') delete novos.etapaId;
  return novos;
}

function SelecionarVinculo({ campo, valor, valores, listas, aoMudar, requerido }) {
  const [rota, titulo] = origem[campo];
  const itens = (listas[rota] || []).filter((i) => (!valores.projetoId || !i.projetoId || String(i.projetoId) === String(valores.projetoId))
    && (campo !== 'projetoId' || !valores.veiculoId || String(i.veiculoId) === String(valores.veiculoId))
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
  const [consultarFiltros, setConsultarFiltros] = useState(false);
  const pecaFixa = Boolean(parametros.pecaId && parametros.projetoId);
  const { listas: catalogos, erro: erroCatalogos } = useListas(pecaFixa ? [] : ['projetos', 'pecas'], revisao);
  const { listas: listasFiltros, erro: erroFiltros } = useListas(!pecaFixa && consultarFiltros ? ['veiculos', 'etapas'] : [], revisao);
  const { dados: peca } = useDados(pecaFixa ? `/pecas/${encodeURIComponent(parametros.pecaId)}` : null, revisao);
  const { dados: projeto } = useDados(pecaFixa ? `/projetos/${encodeURIComponent(parametros.projetoId)}` : null, revisao);
  const { dados, erro, carregando } = useDados('/anexos' + query({ ...filtros, pagina, tamanho: 12 }), revisao);
  const listas = pecaFixa ? { pecas: peca ? [peca] : [], projetos: projeto ? [projeto] : [] } : { ...catalogos, ...listasFiltros };

  function filtrar(campo, valor) {
    setPagina(0);
    setFiltros((atual) => mudarVinculo(atual, campo, valor));
  }

  return <>
    <Cabecalho titulo={pecaFixa ? `Fotos de ${peca?.nome || 'uma peça'}` : 'Galeria'}>
      <button type="button" className="botao" onClick={() => setComparar(true)}><Images size={18} />Comparar fotos</button>
      <button type="button" className="botao primario" onClick={() => setEnviar(true)}><ImagePlus size={18} />{pecaFixa ? 'Adicionar fotos' : 'Adicionar anexos'}</button>
    </Cabecalho>
    <details className="mais-campos filtros-galeria" onToggle={(e) => { if (!pecaFixa && e.currentTarget.open) setConsultarFiltros(true); }}>
      <summary>Filtros</summary>
      <div className="filtros-painel filtros-linha">
        {!pecaFixa && ['veiculoId', 'projetoId', 'pecaId', 'etapaId'].map((c) => <SelecionarVinculo key={c} campo={c} valor={filtros[c]} valores={filtros} listas={listas}
          aoMudar={(v) => filtrar(c, v)} />)}
        <Selecao label="Fase" valor={filtros.fase} aoMudar={(v) => filtrar('fase', v)} vazio="Todas" opcoes={opcoes(fases)} />
        {[['de', 'De'], ['ate', 'Até']].map(([c, label]) =>
          <CampoData key={c} label={label} valor={filtros[c]} aoMudar={(v) => filtrar(c, v)} />)}
        {Object.keys(filtros).some((c) => filtros[c] && (!pecaFixa || !['projetoId', 'pecaId'].includes(c))) &&
          <button className="botao simples" type="button" onClick={() => {
            setFiltros(pecaFixa ? { projetoId: parametros.projetoId, pecaId: parametros.pecaId } : {}); setPagina(0);
          }}>Limpar filtros</button>}
      </div>
    </details>
    <Falha mensagem={erro || erroCatalogos || erroFiltros} />
    {carregando ? <Carregando /> : dados?.itens.length ? <>
      <div className="grade-galeria">{dados.itens.map((anexo, indice) => <AnexoCard key={anexo.id} anexo={anexo}
        listas={listas} prioridade={indice < 3} aoAbrir={() => setAberto(anexo)} />)}</div>
      <Paginas pagina={pagina} tamanho={12} total={dados.total} aoMudar={setPagina} />
    </> : !erro && <Vazio icone={Image} titulo="Nenhum anexo encontrado" detalhe="Adicione fotos, comprovantes ou manuais vinculados a um projeto." />}
    {enviar && <Upload key={String(pecaFixa)} listas={listas} erroListas={erroCatalogos}
      somenteFoto={pecaFixa} iniciais={pecaFixa ? { ...filtros, projetoId: parametros.projetoId, pecaId: parametros.pecaId } : filtros}
      aoFechar={(total) => {
        setEnviar(false);
        if (total) {
          atualizar(); setPagina(0);
          notificar(total === 1 ? 'Anexo enviado.' : `${total} anexos enviados.`);
        }
      }} />}
    {aberto && <AbrirAnexo anexo={aberto} aoFechar={() => setAberto(null)} aoExcluir={() => {
      setAberto(null); atualizar(); setPagina(0); notificar('Anexo arquivado.');
    }} />}
    {comparar && <Comparacao filtros={filtros} catalogos={pecaFixa ? null : catalogos}
      erroCatalogos={erroCatalogos} aoFechar={() => setComparar(false)} />}
  </>;
}

function AnexoCard({ anexo, listas, prioridade, aoAbrir }) {
  const cartao = useRef(null);
  const foto = anexo.tipo.startsWith('image/');
  const carregar = usePertoDaTela(cartao, { ativo: foto, prioridade });
  const link = useArquivo(carregar ? anexo.id : null, null, carregarMiniatura);
  const projeto = listas.projetos?.find((p) => p.id === anexo.projetoId);
  const peca = listas.pecas?.find((p) => p.id === anexo.pecaId);
  return <button ref={cartao} type="button" className="anexo-card cartao" onClick={aoAbrir}>
    <div className="anexo-imagem">{link ? <img src={link} alt={anexo.nome} decoding="async" /> : foto ? <Image size={32} /> : <FileText size={32} />}
      <Etiqueta valor={anexo.fase} /></div>
    <div className="anexo-rodape"><strong>{anexo.nome}</strong><small>{projeto?.nome || 'Projeto'}{peca && ` · ${peca.nome}`}</small>
      <time dateTime={anexo.data}>{dataBr(anexo.data)}</time></div>
  </button>;
}

function ArquivoSelecionado({ item, aoRemover }) {
  const { arquivo, tipo } = item;
  const previa = useArquivo(null, tipo.startsWith('image/') ? arquivo : null);
  return <li>
    {previa ? <img src={previa} alt="" loading="lazy" /> : <FileText size={20} aria-hidden="true" />}
    <span>{arquivo.name}</span>
    <button className="botao icone simples" type="button" aria-label={`Remover ${arquivo.name}`} onClick={aoRemover}>
      <X size={16} />
    </button>
  </li>;
}

function Upload({ listas, erroListas, iniciais, somenteFoto, aoFechar }) {
  const [arquivos, setArquivos] = useState([]);
  const proximoId = useRef(0);
  const [valores, setValores] = useState(() => ({ data: hoje(), ...iniciais, fase: iniciais.fase || 'GERAL' }));
  const [erro, setErro] = useState('');
  const [progresso, setProgresso] = useState(0);
  const [totalEnviado, setTotalEnviado] = useState(0);
  const { listas: outrosVinculos, erro: erroVinculos } = useListas(somenteFoto ? [] :
    (listas.etapas ? ['atividades', 'despesas'] : ['atividades', 'despesas', 'etapas']));
  const vinculos = { ...listas, ...outrosVinculos };
  const erroCatalogos = erroListas || erroVinculos;
  const enviando = progresso > 0;
  const unico = arquivos.length === 1 ? arquivos[0] : null;

  function mudar(campo, valor) {
    setValores((atuais) => mudarVinculo(atuais, campo, valor));
  }

  function adicionar(selecionados) {
    const novos = [];
    const falhas = [];
    for (const arquivo of selecionados) {
      try {
        const tipo = tipoAnexo(arquivo);
        if (somenteFoto && !tipo.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
        novos.push({ id: proximoId.current++, arquivo, tipo, envio: { current: null } });
      } catch (e) { falhas.push(`${arquivo.name} — ${e.message}`); }
    }
    setArquivos((atuais) => [...atuais, ...novos]);
    setErro(falhas.join(' '));
  }

  async function salvar(e) {
    e.preventDefault();
    if (enviando || !arquivos.length || erroCatalogos) return;
    setErro('');
    const dados = { data: valores.data, fase: valores.fase };
    Object.keys(origem).filter((c) => c !== 'veiculoId').forEach((c) => { if (valores[c]) dados[c] = Number(valores[c]); });
    let enviados = 0;
    try {
      for (const { arquivo, nome, envio } of arquivos) {
        setProgresso(enviados + 1);
        await enviarAnexo(arquivo, { ...dados, nome: nome || null }, envio);
        enviados++;
      }
    } catch (e) {
      setErro(`${arquivos[enviados].arquivo.name} — ${e.message}`);
      setArquivos(arquivos.slice(enviados));
      setTotalEnviado(totalEnviado + enviados);
      return;
    } finally { setProgresso(0); }
    aoFechar(totalEnviado + enviados);
  }

  function fechar() {
    if (!enviando) aoFechar(totalEnviado);
  }

  return <Dialogo titulo={somenteFoto ? 'Adicionar fotos' : 'Adicionar anexos'} aoFechar={fechar} largo>
    <form className="formulario" onSubmit={salvar}>
      <Falha mensagem={erro || erroCatalogos} />
      {totalEnviado > 0 && <small role="status">{totalEnviado === 1 ? '1 arquivo já enviado.' : `${totalEnviado} arquivos já enviados.`}</small>}
      <fieldset className="grade-formulario campos-upload" disabled={enviando}>
        <div className="campo campo-largo">
          <EscolherArquivos aoEscolher={adicionar} multiplo aceitarPdf={!somenteFoto} desativado={enviando} />
          {arquivos.length > 0 && <ul className="arquivos-selecionados" aria-label="Arquivos selecionados">
            {arquivos.map((item) => <ArquivoSelecionado key={item.id} item={item}
              aoRemover={() => setArquivos((atuais) => atuais.filter((a) => a.id !== item.id))} />)}
          </ul>}
        </div>
        {!somenteFoto && unico && <label className="campo"><span>Nome de exibição</span><input type="text" placeholder={unico.arquivo.name} maxLength={255}
          value={unico.nome || ''} onChange={(e) => {
            const nome = e.target.value;
            setArquivos([{ ...unico, nome }]);
          }} /></label>}
        <Selecao label="Fase" valor={valores.fase} aoMudar={(v) => mudar('fase', v)} opcoes={opcoes(somenteFoto ? ['GERAL', 'ANTES', 'DURANTE', 'DEPOIS'] : fases)} />
        {!somenteFoto && Object.keys(origem).filter((c) => c !== 'veiculoId').map((c) => <SelecionarVinculo key={c} campo={c} valor={valores[c]} valores={valores} listas={vinculos}
          requerido={c === 'projetoId'} aoMudar={(v) => mudar(c, v)} />)}
        {!somenteFoto && <CampoData label="Data" valor={valores.data} aoMudar={(v) => mudar('data', v)} requerido />}
      </fieldset>
      <div className="rodape-formulario"><button className="botao" type="button" disabled={enviando} onClick={fechar}>{totalEnviado ? 'Fechar' : 'Cancelar'}</button>
        <button className="botao primario" type="submit" disabled={enviando || !arquivos.length || Boolean(erroCatalogos)}>
          {enviando ? <span role="status">Enviando {progresso} de {arquivos.length}…</span> : 'Salvar'}
        </button></div>
    </form>
  </Dialogo>;
}

function AbrirAnexo({ anexo, aoFechar, aoExcluir }) {
  const foto = anexo.tipo.startsWith('image/');
  const url = useArquivo(foto ? anexo.id : null, null, carregarFotoOriginal);
  const [erro, setErro] = useState('');
  const [agindo, setAgindo] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  async function operar(excluir) {
    setAgindo(true);
    setErro('');
    try {
      if (excluir) { await api(`/anexos/${anexo.id}`, { method: 'DELETE' }); aoExcluir(); }
      else {
        const arquivo = foto ? await carregarFotoOriginal(anexo.id) : await api(`/anexos/${anexo.id}/arquivo`, { arquivo: true });
        if (!arquivo) throw new Error('Não foi possível baixar a foto.');
        baixar(arquivo, anexo.nome);
      }
    } catch (e) { setErro(e.message); }
    finally { setAgindo(false); }
  }
  return <Dialogo titulo={anexo.nome} texto={`${rotulo(anexo.fase)} · ${dataBr(anexo.data)}`} aoFechar={aoFechar} largo>
    <div className="formulario">
      {!foto && <FileText size={54} />}
      {foto && url && <img className="foto-aberta" src={url} alt={anexo.nome} decoding="async" />}
      {foto && url === '' && <Carregando texto="Carregando foto…" />}
      {foto && url === false && <Falha mensagem="Foto indisponível." />}
      <Falha mensagem={erro} />
      {confirmar && <p role="status">Arquivar este anexo?</p>}
      <div className="rodape-formulario">
        <button type="button" className="botao simples perigo" disabled={agindo} onClick={() => confirmar ? operar(true) : setConfirmar(true)}>
          <Trash2 size={16} />{confirmar ? 'Confirmar arquivamento' : 'Arquivar'}</button>
        <button type="button" className="botao primario" disabled={agindo} onClick={() => operar(false)}><Download size={16} />Baixar</button>
      </div>
    </div>
  </Dialogo>;
}

function Comparacao({ filtros, catalogos, erroCatalogos, aoFechar }) {
  const [projetoId, setProjeto] = useState(filtros.projetoId || '');
  const [pecaId, setPeca] = useState(filtros.pecaId || '');
  const [atual, setAtual] = useState({});
  const [mistura, setMistura] = useState(50);
  const base = { projetoId, pecaId, veiculoId: filtros.veiculoId, tamanho: 100 };
  const { dados: antes, erro: erroAntes, carregando: carregandoAntes } = useDados('/anexos' + query({ ...base, fase: 'ANTES' }));
  const { dados: depois, erro: erroDepois, carregando: carregandoDepois } = useDados('/anexos' + query({ ...base, fase: 'DEPOIS' }));
  const { listas: catalogosComparacao, erro: erroListas } = useListas(catalogos ? [] : ['projetos', 'pecas']);
  const listas = catalogos || catalogosComparacao;
  const fotosAntes = antes?.itens.filter((anexo) => anexo.tipo.startsWith('image/')) || [];
  const fotosDepois = depois?.itens.filter((anexo) => anexo.tipo.startsWith('image/')) || [];
  const fAntes = atual.antes || fotosAntes[0]?.id;
  const fDepois = atual.depois || fotosDepois[0]?.id;
  const uAntes = useArquivo(fAntes, null, carregarFotoOriginal);
  const uDepois = useArquivo(fDepois, null, carregarFotoOriginal);
  const temFotos = Boolean(fAntes && fDepois);
  const erro = erroAntes || erroDepois || erroCatalogos || erroListas;
  const indisponivel = uAntes === false || uDepois === false;
  return <Dialogo titulo="Comparar antes e depois" aoFechar={aoFechar} largo>
    <div className="formulario">
      <Falha mensagem={erro} />
      <div className="grade-formulario">
        <SelecionarVinculo campo="projetoId" valor={projetoId} valores={{ projetoId, veiculoId: filtros.veiculoId }} listas={listas}
          aoMudar={(v) => { setProjeto(v); setPeca(''); setAtual({}); }} />
        <SelecionarVinculo campo="pecaId" valor={pecaId} valores={{ projetoId }} listas={listas}
          aoMudar={(v) => { setPeca(v); setAtual({}); }} />
        <Selecao label="Antes" valor={fAntes} aoMudar={(id) => setAtual({ ...atual, antes: id })} vazio={fAntes ? undefined : 'Nenhuma foto'}
          opcoes={opcoesRegistro('anexos', fotosAntes)} />
        <Selecao label="Depois" valor={fDepois} aoMudar={(id) => setAtual({ ...atual, depois: id })} vazio={fDepois ? undefined : 'Nenhuma foto'}
          opcoes={opcoesRegistro('anexos', fotosDepois)} />
      </div>
      {(carregandoAntes || carregandoDepois || (temFotos && !indisponivel && (!uAntes || !uDepois))) && <Carregando />}
      {temFotos && indisponivel && <Falha mensagem="Não foi possível carregar as duas fotos para comparação." />}
      {temFotos && uAntes && uDepois && <>
        <div className="comparacao">
          <img src={uAntes} alt="Antes da restauração" />
          <img src={uDepois} alt="Depois da restauração" style={{ clipPath: `inset(0 0 0 ${mistura}%)` }} />
          <span className="divisor-foto" style={{ left: mistura + '%' }} /><span className="legenda-foto esquerda">Antes</span>
          <span className="legenda-foto direita">Depois</span>
        </div><label className="campo"><span>Posição da divisão</span>
          <input type="range" min="0" max="100" value={mistura} onChange={(e) => setMistura(Number(e.target.value))} /></label></>}
      {!erro && !carregandoAntes && !carregandoDepois && !temFotos &&
        <Vazio icone={Images} titulo="Comparação indisponível" detalhe="Adicione uma fotografia na fase Antes e outra na fase Depois." />}
    </div>
  </Dialogo>;
}
