import { recursos, campo, relacoes, gruposProdutos, padraoWd40 } from './recursos.js';
import { banco, coluna, paraJson, paraSql, tabela } from './banco.js';
import { ausente, conflito, invalido, id, dataValida, hoje, periodo, minutos, decimal, dinheiro, concluidas } from './regras.js';

export function recurso(nome) {
  if (!Object.hasOwn(recursos, nome)) ausente();
  return recursos[nome];
}

export async function obter(tx, nome, owner, identificador, opcional = false) {
  const r = recurso(nome);
  const [linha] = await tx`SELECT * FROM ${tabela(tx, r.tabela)}
    WHERE owner_id = ${owner} AND id = ${identificador} AND excluido_em IS NULL`;
  if (!linha && !opcional) ausente();
  return linha ? paraJson(linha) : null;
}

export async function todos(tx, nome, owner) {
  const r = recurso(nome);
  const registros = await tx`SELECT * FROM ${tabela(tx, r.tabela)} WHERE owner_id = ${owner} AND excluido_em IS NULL ORDER BY id DESC`;
  return registros.map(paraJson);
}

export async function porVinculo(tx, nome, owner, chave, valor) {
  const r = recurso(nome);
  const registros = await tx`SELECT * FROM ${tabela(tx, r.tabela)}
    WHERE owner_id = ${owner} AND excluido_em IS NULL AND ${tx(coluna(chave))} = ${valor} ORDER BY id DESC`;
  return registros.map(paraJson);
}

export async function bloquear(tx, owner) {
  const [usuario] = await tx`SELECT id FROM ${tabela(tx, 'usuarios')} WHERE id = ${owner} FOR UPDATE`;
  if (!usuario) ausente();
}

export async function inserir(tx, nome, valores) {
  const [registro] = await tx`INSERT INTO ${tabela(tx, recurso(nome).tabela)} ${tx(paraSql(valores))} RETURNING *`;
  return paraJson(registro);
}

export async function atualizar(tx, nome, owner, identificador, valores) {
  const tab = tabela(tx, recurso(nome).tabela);
  const [registro] = await tx`UPDATE ${tab} SET ${tx(paraSql({ ...valores, atualizadoEm: new Date() }))},
    versao = versao + 1 WHERE owner_id = ${owner} AND id = ${identificador} RETURNING *`;
  return paraJson(registro);
}

export async function auditar(tx, owner, acao, nome, registroId) {
  await inserir(tx, 'auditoria', { ownerId: owner, acao, recurso: nome, registroId });
}

export async function associacoes(tx, chave, owner, apenasIds) {
  if (apenasIds?.length === 0) return new Map();
  const r = relacoes[chave];
  const filtrar = apenasIds ? tx`AND pai.id IN ${tx(apenasIds)}` : tx``;
  const itens = await tx`SELECT rel.${tx(r.origem)} AS pai, rel.${tx(r.destino)} AS filho
    FROM ${tabela(tx, r.tabela)} rel JOIN ${tabela(tx, recurso(r.recurso).tabela)} pai ON pai.id = rel.${tx(r.origem)}
    WHERE pai.owner_id = ${owner} AND pai.excluido_em IS NULL ${filtrar} ORDER BY rel.${tx(r.destino)}`;
  const mapa = new Map();
  for (const { pai, filho } of itens) {
    if (!mapa.has(pai)) mapa.set(pai, []);
    mapa.get(pai).push(filho);
  }
  return mapa;
}

async function substituir(tx, chave, identificador, ids) {
  const r = relacoes[chave];
  const tab = tabela(tx, r.tabela);
  await tx`DELETE FROM ${tab} WHERE ${tx(r.origem)} = ${identificador}`;
  if (ids.length) await tx`INSERT INTO ${tab} ${tx(ids.map((destino) => ({ [r.origem]: identificador, [r.destino]: destino })))}`;
}

export function dto(nome, registro) {
  const result = { id: registro.id, criadoEm: registro.criadoEm, atualizadoEm: registro.atualizadoEm, versao: registro.versao };
  for (const [chave, def] of Object.entries(recurso(nome).campos)) {
    const { tipo, oculto } = campo(def);
    if (oculto) continue;
    const valor = registro[chave];
    result[chave] = valor != null && ['moeda', 'quantidade', 'ano'].includes(tipo) ? Number(valor) : valor;
  }
  if (nome === 'produtos') result.estoqueBaixo = decimal(registro.quantidadeDisponivel).lte(registro.estoqueMinimo);
  return result;
}

async function produtosUtilizados(tx, owner, atividades) {
  const mapa = new Map();
  if (!atividades.length) return mapa;
  const itens = await tx`SELECT atividade_id, produto_id, quantidade, quantidade_baixada, quantidade_pendente
    FROM ${tabela(tx, 'atividades_produtos_saldos')}
    WHERE owner_id = ${owner} AND atividade_id IN ${tx(atividades)} ORDER BY produto_id`;
  for (const { atividade_id, produto_id, quantidade, quantidade_baixada, quantidade_pendente } of itens) {
    if (!mapa.has(atividade_id)) mapa.set(atividade_id, []);
    mapa.get(atividade_id).push({ produtoId: produto_id, quantidade: Number(quantidade),
      quantidadeBaixada: Number(quantidade_baixada), quantidadePendente: quantidade_pendente });
  }
  return mapa;
}

export async function apresentar(tx, nome, owner, linhas) {
  const chaves = Object.keys(relacoes).filter((c) => relacoes[c].recurso === nome);
  const ids = linhas.map((registro) => registro.id);
  const mapas = {};
  for (const chave of chaves) mapas[chave] = await associacoes(tx, chave, owner, ids);
  if (nome === 'atividades') mapas.produtosUtilizados = await produtosUtilizados(tx, owner, ids);
  return linhas.map((registro) => ({
    ...dto(nome, registro),
    ...Object.fromEntries(Object.entries(mapas).map(([chave, mapa]) => [chave, mapa.get(registro.id) || []])),
  }));
}

function grupoPeloNome(tx, nome) {
  return tx`CASE
    WHEN ${nome} ~* ${gruposProdutos.limpeza} THEN 'limpeza'
    WHEN ${nome} ~* ${gruposProdutos.lixas} THEN 'lixas'
    WHEN ${nome} ~* ${gruposProdutos.pintura} THEN 'pintura'
  END`;
}

export async function listar(tx, nome, owner, filtros) {
  const r = recurso(nome);
  const pagina = Number(filtros.pagina ?? 0);
  const tamanho = Number(filtros.tamanho ?? 20);
  if (!Number.isInteger(pagina) || !Number.isInteger(tamanho) || pagina < 0 || tamanho < 1 || tamanho > 100 ||
      pagina * tamanho > 2147483647) invalido('Paginação inválida. Use até 100 registros por página.');
  let condicao = tx`owner_id = ${owner} AND excluido_em IS NULL`;
  const q = filtros.q?.trim();
  if (q && r.busca) {
    const termo = '%' + q.replace(/[!%_]/g, '!$&') + '%';
    let busca = tx`false`;
    for (const chave of r.busca.split(' ')) {
      const texto = campo(r.campos[chave]).caixaAlta ? termo.toUpperCase() : termo;
      busca = tx`${busca} OR ${tx(coluna(chave))} ILIKE ${texto} ESCAPE '!'`;
    }
    condicao = tx`${condicao} AND (${busca})`;
  }
  for (const chave of Object.keys(r.refs || {})) {
    if (filtros[chave]) condicao = tx`${condicao} AND ${tx(coluna(chave))} = ${id(filtros[chave], chave)}`;
  }
  for (const chave of ['status', 'prioridade', 'fase', 'tipo', 'propriedade', 'destinacao']) {
    if (r.campos[chave] && filtros[chave]) condicao = tx`${condicao} AND ${tx(coluna(chave))} = ${filtros[chave]}`;
  }
  if (r.data && filtros.de) condicao = tx`${condicao} AND ${tx(coluna(r.data))} >= ${dataValida(filtros.de)}`;
  if (r.data && filtros.ate) condicao = tx`${condicao} AND ${tx(coluna(r.data))} <= ${dataValida(filtros.ate)}`;
  if (nome === 'produtos' && filtros.baixo === 'true') condicao = tx`${condicao} AND quantidade_disponivel <= estoque_minimo`;
  if (nome === 'produtos' && filtros.grupo) {
    if (!Object.hasOwn(gruposProdutos, filtros.grupo)) invalido('Grupo de produtos inválido.');
    condicao = tx`${condicao} AND COALESCE(
      CASE WHEN marca ~* ${padraoWd40} THEN 'limpeza' END,
      ${grupoPeloNome(tx, tx`nome`)},
      (SELECT ${grupoPeloNome(tx, tx`c.nome`)} FROM ${tabela(tx, 'categorias_produtos')} c
       WHERE c.id = categoria_id AND c.owner_id = ${owner} AND c.excluido_em IS NULL)
    ) = ${filtros.grupo}`;
  }
  if (nome === 'anexos' && filtros.veiculoId) condicao = tx`${condicao} AND projeto_id IN (
    SELECT id FROM ${tabela(tx, 'projetos')} WHERE owner_id = ${owner} AND excluido_em IS NULL AND veiculo_id = ${id(filtros.veiculoId)})`;
  if (nome === 'atividades') {
    for (const [campoFiltro, chave] of [['pecaId', 'pecaIds'], ['ferramentaId', 'ferramentaIds']]) {
      if (!filtros[campoFiltro]) continue;
      const relacao = relacoes[chave];
      condicao = tx`${condicao} AND id IN (SELECT ${tx(relacao.origem)} FROM ${tabela(tx, relacao.tabela)}
        WHERE ${tx(relacao.destino)} = ${id(filtros[campoFiltro])})`;
    }
  }
  const tab = tabela(tx, r.tabela);
  const ordem = r.data ? tx`${tx(coluna(r.data))} DESC NULLS LAST, id DESC` : tx`id DESC`;
  const item = await tx`SELECT * FROM ${tab} WHERE ${condicao} ORDER BY ${ordem} LIMIT ${tamanho} OFFSET ${pagina * tamanho}`;
  const [{ total }] = await tx`SELECT count(*) AS total FROM ${tab} WHERE ${condicao}`;
  return { itens: await apresentar(tx, nome, owner, item.map(paraJson)), pagina, tamanho, total };
}

function validarValor(chave, valor, definicao) {
  const { tipo, obrigatorio, opcoes, caixaAlta } = campo(definicao);
  if (valor == null) {
    if (obrigatorio) invalido(`Informe o campo ${chave}.`);
    return null;
  }
  if (tipo === 'id') return id(valor, chave);
  if (tipo === 'ano') {
    const ano = typeof valor === 'number' ? String(valor) : valor;
    if (typeof ano !== 'string' || !/^[0-9]{4}$/.test(ano) || ano < '1886' || ano > '2200') {
      invalido('Informe um ano de fabricação com quatro dígitos, entre 1886 e 2200.');
    }
    return ano;
  }
  if (tipo === 'inteiro') {
    if (!Number.isInteger(valor) || valor < 0 || valor > 2147483647) invalido(`Campo ${chave} inválido.`);
    return valor;
  }
  if (tipo === 'moeda' || tipo === 'quantidade') {
    const escala = tipo === 'moeda' ? 2 : 4;
    const quantia = validarDecimal(chave, valor, escala);
    return quantia.toFixed(escala);
  }
  if (tipo === 'booleano') {
    if (typeof valor !== 'boolean') invalido(`Campo ${chave} inválido.`);
    return valor;
  }
  if (tipo === 'data') return dataValida(valor, chave);
  if (tipo === 'hora') {
    if (typeof valor !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(valor)) invalido(`Horário ${chave} inválido.`);
    return valor;
  }
  if (typeof valor !== 'string' || (obrigatorio && !valor.trim()) || valor.length > (tipo === 'area' ? 20000 : 255) ||
      (opcoes && !opcoes.split(' ').includes(valor))) invalido(`Campo ${chave} inválido.`);
  if (caixaAlta) {
    const texto = valor.trim().toUpperCase();
    if (texto.length > 255) invalido(`Campo ${chave} inválido.`);
    return texto || null;
  }
  return valor.trim() || null;
}

export function validarDecimal(chave, valor, escala) {
  if (!/^\d+(\.\d+)?$/.test(String(valor))) invalido(`Campo ${chave} inválido.`);
  const quantia = decimal(valor);
  if (quantia.isNegative() || quantia.decimalPlaces() > escala || quantia.gte(decimal(10).pow(16 - escala))) {
    invalido(`Campo ${chave} inválido.`);
  }
  return quantia;
}

function lerProdutosUtilizados(valor) {
  if (!Array.isArray(valor) || valor.length > 100) invalido('Informe até 100 produtos utilizados.');
  const produtos = new Set();
  return valor.map((item) => {
    const produtoId = id(item?.produtoId, 'Produto');
    const quantidade = validarDecimal('quantidade utilizada', item.quantidade, 4);
    if (quantidade.lte(0)) invalido('A quantidade utilizada deve ser maior que zero.');
    if (produtos.has(produtoId)) invalido('Informe cada produto utilizado uma única vez.');
    produtos.add(produtoId);
    return { produtoId, quantidade: quantidade.toFixed(4) };
  });
}

export function lerCampos(nome, corpo, anterior = {}) {
  const r = recurso(nome);
  const result = {};
  const links = {};
  let produtos;
  for (const [chave, valor] of Object.entries(corpo)) {
    if (Object.hasOwn(relacoes, chave) && relacoes[chave].recurso === nome) {
      if (!Array.isArray(valor) || valor.length > 100) invalido(`Informe até 100 registros em ${chave}.`);
      links[chave] = [...new Set(valor.map((i) => id(i)))];
    } else if (nome === 'atividades' && chave === 'produtosUtilizados') {
      produtos = lerProdutosUtilizados(valor);
    } else if (Object.hasOwn(r.campos, chave) && !campo(r.campos[chave]).calculado && !campo(r.campos[chave]).oculto) {
      result[chave] = validarValor(chave, valor, r.campos[chave]);
    } else if (chave !== 'versao') invalido(`Campo desconhecido: ${chave}.`);
  }
  for (const [chave, def] of Object.entries(r.campos)) {
    const d = campo(def);
    if (d.calculado || d.oculto || Object.hasOwn(result, chave) || Object.hasOwn(anterior, chave)) continue;
    if (d.padrao !== undefined) result[chave] = d.padrao;
    else if (d.obrigatorio) invalido(`Informe o campo ${chave}.`);
  }
  return { result, links, produtos };
}

export async function validarVinculos(tx, nome, owner, valores) {
  for (const [chave, alvo] of Object.entries(recurso(nome).refs || {})) {
    if (valores[chave] == null) continue;
    const ref = await obter(tx, alvo, owner, valores[chave]);
    if (valores.projetoId != null && ref.projetoId != null && valores.projetoId !== ref.projetoId) {
      invalido(`O vínculo ${chave} pertence a outro projeto.`);
    }
    if (nome === 'anexos' && chave === 'etapaId' && valores.pecaId != null && valores.pecaId !== ref.pecaId) {
      invalido('A etapa pertence a outra peça.');
    }
    if (nome === 'anexos' && chave === 'atividadeId' && valores.pecaId != null) {
      const pecas = await associacoes(tx, 'pecaIds', owner, [ref.id]);
      if (!pecas.get(ref.id)?.includes(valores.pecaId)) invalido('A peça não está vinculada à atividade.');
    }
  }
}

export async function consumoAtivo(tx, owner, atividade) {
  const tab = tabela(tx, 'movimentacoes_estoque');
  const [r] = await tx`SELECT 1 FROM ${tab} m WHERE m.owner_id = ${owner} AND m.atividade_id = ${atividade}
    AND m.tipo = 'CONSUMO' AND NOT EXISTS (SELECT FROM ${tab} e WHERE e.origem_id = m.id) LIMIT 1`;
  return Boolean(r);
}

async function conferirChecklist(tx, owner, chave, identificador) {
  if (identificador && (await porVinculo(tx, 'checklists', owner, chave, identificador)).some((c) => !c.concluido)) {
    invalido('Conclua todos os itens do checklist primeiro.');
  }
}

async function aplicarRegras(tx, nome, owner, dados, anterior, links) {
  const r = { ...anterior, ...dados };
  switch (nome) {
    case 'projetos':
      periodo(r.inicio, r.previsao);
      break;
    case 'pecas':
      if (concluidas.has(r.status) && !r.conclusao) dados.conclusao = hoje();
      break;
    case 'atividades': {
      if (r.intervaloMinutos > 1439) invalido('Intervalo inválido.');
      const projeto = await obter(tx, 'projetos', owner, r.projetoId);
      if (!r.maoObraPropria) dados.valorHora = 0;
      else if (!anterior.id || !anterior.maoObraPropria) dados.valorHora = projeto.valorHora;
      dados.minutosEfetivos = minutos(r.inicio, r.termino, r.intervaloMinutos);
      if (anterior.id && r.data !== anterior.data && await consumoAtivo(tx, owner, anterior.id)) {
        conflito('Estorne o consumo da atividade antes de alterar a data.');
      }
      for (const pecaId of links.pecaIds) {
        const peca = await obter(tx, 'pecas', owner, pecaId);
        if (peca.projetoId !== r.projetoId) invalido('As peças devem pertencer ao projeto da atividade.');
      }
      for (const ferramentaId of links.ferramentaIds) await obter(tx, 'ferramentas', owner, ferramentaId);
      break;
    }
    case 'etapas': {
      periodo(r.inicio, r.prazo);
      if (r.peso < 1 || r.peso > 100 || r.complexidade < 1 || r.complexidade > 10) invalido('Use peso de 1 a 100 e complexidade de 1 a 10.');
      const grafo = await associacoes(tx, 'dependenciaIds', owner);
      const engaja = ['EM_ANDAMENTO', 'CONCLUIDO'].includes(r.status);
      for (const dependencia of links.dependenciaIds) {
        const requisito = await obter(tx, 'etapas', owner, dependencia);
        if (requisito.projetoId !== r.projetoId) invalido('A dependência deve pertencer ao mesmo projeto.');
        if (r.id) {
          const fila = [dependencia];
          const vistos = new Set();
          while (fila.length) {
            const proximo = fila.pop();
            if (proximo === r.id) invalido('A dependência criaria um ciclo.');
            if (!vistos.has(proximo)) fila.push(...(grafo.get(proximo) || []));
            vistos.add(proximo);
          }
        }
        if (engaja && requisito.status !== 'CONCLUIDO') invalido('Conclua as dependências antes de iniciar ou concluir a etapa.');
      }
      if (r.status === 'CONCLUIDO') await conferirChecklist(tx, owner, 'etapaId', r.id);
      else if (r.id && anterior.status === 'CONCLUIDO') {
        for (const [pai, deps] of grafo) {
          if (deps.includes(r.id) && ['CONCLUIDO', 'EM_ANDAMENTO'].includes((await obter(tx, 'etapas', owner, pai)).status)) {
            invalido('Reabra ou pause as etapas dependentes antes de retornar esta etapa.');
          }
        }
        if ((await porVinculo(tx, 'pendencias', owner, 'etapaId', r.id)).some((p) => p.status === 'CONCLUIDO')) {
          invalido('Reabra as pendências dependentes antes de retornar esta etapa.');
        }
      }
      break;
    }
    case 'despesas': {
      if (decimal(r.quantidade).lte(0)) invalido('A quantidade deve ser maior que zero.');
      dados.valorTotal = dinheiro(r.quantidade, r.valorUnitario);
      dados.dataPagamento = r.status === 'PAGA' ? (r.dataPagamento || hoje()) : null;
      periodo(r.data, dados.dataPagamento);
      if (r.id) {
        for (const m of await porVinculo(tx, 'movimentacoes', owner, 'despesaId', r.id)) {
          if (r.destinacao !== 'ESTOQUE' || r.status === 'PREVISTA' ||
              !decimal(dados.valorTotal).equals(dinheiro(m.quantidade, m.valorUnitario))) {
            invalido('O valor registrado na entrada de estoque precisa ser preservado.');
          }
        }
        for (const m of await porVinculo(tx, 'manutencoes', owner, 'despesaId', r.id)) {
          if (!decimal(dados.valorTotal).equals(m.custo)) invalido('O valor precisa corresponder à manutenção vinculada.');
        }
      }
      break;
    }
    case 'manutencoes':
      periodo(r.data, r.proxima);
      if (r.despesaId && !decimal(r.custo).equals((await obter(tx, 'despesas', owner, r.despesaId)).valorTotal)) {
        invalido('O custo da manutenção deve ser igual ao lançamento vinculado.');
      }
      break;
    case 'pendencias':
      periodo(r.inicio, r.prazo);
      if (r.status === 'CONCLUIDO') {
        if (r.etapaId && (await obter(tx, 'etapas', owner, r.etapaId)).status !== 'CONCLUIDO') invalido('Conclua primeiro a etapa vinculada.');
        await conferirChecklist(tx, owner, 'pendenciaId', r.id);
      }
      break;
    case 'checklists': {
      if (Boolean(r.etapaId) === Boolean(r.pendenciaId)) invalido('Informe uma etapa ou uma pendência.');
      const pai = r.etapaId ? await obter(tx, 'etapas', owner, r.etapaId) : await obter(tx, 'pendencias', owner, r.pendenciaId);
      if (!r.concluido && pai.status === 'CONCLUIDO') invalido('Reabra a tarefa antes de incluir itens pendentes.');
      break;
    }
  }
}

async function atualizarManutencao(tx, owner, ferramentaId) {
  const [ultima] = await tx`SELECT data, proxima FROM ${tabela(tx, 'manutencoes_ferramentas')}
    WHERE owner_id = ${owner} AND ferramenta_id = ${ferramentaId} AND excluido_em IS NULL ORDER BY data DESC, id DESC LIMIT 1`;
  await atualizar(tx, 'ferramentas', owner, ferramentaId, { ultimaManutencao: ultima?.data ?? null, proximaManutencao: ultima?.proxima ?? null });
}

async function sincronizarPagamento(tx, owner, despesa) {
  const [p] = await porVinculo(tx, 'pagamentos', owner, 'despesaId', despesa.id);
  if (despesa.status !== 'PAGA') {
    if (p) await atualizar(tx, 'pagamentos', owner, p.id, { excluidoEm: new Date() });
  } else {
    const valores = { data: despesa.dataPagamento, valor: despesa.valorTotal, forma: despesa.formaPagamento };
    if (p) await atualizar(tx, 'pagamentos', owner, p.id, valores);
    else await inserir(tx, 'pagamentos', { ownerId: owner, despesaId: despesa.id, ...valores });
  }
}

export async function salvar(nome, owner, identificador, corpo) {
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    return salvarEmTransacao(tx, nome, owner, identificador, corpo);
  });
}

export async function cadastrarCarro(owner, corpo) {
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const veiculo = await salvarEmTransacao(tx, 'veiculos', owner, null, {
      marca: corpo.marca, modelo: corpo.modelo, ano: corpo.ano,
    });
    return salvarEmTransacao(tx, 'projetos', owner, null, { veiculoId: veiculo.id, nome: `${veiculo.marca} ${veiculo.modelo}` });
  });
}

export async function salvarEmTransacao(tx, nome, owner, identificador, corpo) {
  if (recurso(nome).somenteLeitura) invalido('Use a operação específica deste recurso.');
  const anterior = identificador ? await obter(tx, nome, owner, identificador) : {};
  if (Object.hasOwn(corpo, 'versao') && (typeof corpo.versao !== 'number' || corpo.versao !== anterior.versao)) {
    conflito('O registro foi alterado. Atualize a página.');
  }
  if (!anterior.id && ['pecas', 'produtos', 'ferramentas'].includes(nome) && corpo.categoriaId == null) {
    const catalogo = `categorias-${nome}`;
    const [existente] = await tx`SELECT id FROM ${tabela(tx, recurso(catalogo).tabela)}
      WHERE owner_id = ${owner} AND excluido_em IS NULL AND lower(nome) = 'sem categoria'`;
    const categoria = existente || await salvarEmTransacao(tx, catalogo, owner, null, { nome: 'Sem categoria' });
    corpo = { ...corpo, categoriaId: categoria.id };
  }
  const { result, links, produtos } = lerCampos(nome, corpo, anterior);
  const fixos = { etapas: ['projetoId', 'pecaId'], checklists: ['etapaId', 'pendenciaId'], manutencoes: ['ferramentaId'] };
  for (const chave of fixos[nome] || ['projetoId']) {
    if (anterior.id && Object.hasOwn(result, chave) && anterior[chave] !== result[chave]) invalido(`O vínculo ${chave} é definido no cadastro.`);
  }
  for (const [chave, relacao] of Object.entries(relacoes)) {
    if (relacao.recurso === nome && !Object.hasOwn(links, chave)) {
      links[chave] = anterior.id ? (await associacoes(tx, chave, owner, [anterior.id])).get(anterior.id) || [] : [];
    }
  }
  await validarVinculos(tx, nome, owner, { ...anterior, ...result });
  await aplicarRegras(tx, nome, owner, result, anterior, links);
  const registro = anterior.id ? await atualizar(tx, nome, owner, anterior.id, result) : await inserir(tx, nome, { ownerId: owner, ...result });
  for (const [chave, ids] of Object.entries(links)) await substituir(tx, chave, registro.id, ids);
  if (produtos) {
    for (const { produtoId } of produtos) await obter(tx, 'produtos', owner, produtoId);
    const usos = tabela(tx, 'atividades_produtos');
    await tx`DELETE FROM ${usos} WHERE owner_id = ${owner} AND atividade_id = ${registro.id}`;
    if (produtos.length) {
      await tx`INSERT INTO ${usos} ${tx(produtos.map((p) => paraSql({ ownerId: owner, atividadeId: registro.id, ...p })))}`;
    }
  }
  if (nome === 'despesas') await sincronizarPagamento(tx, owner, registro);
  if (nome === 'manutencoes') await atualizarManutencao(tx, owner, registro.ferramentaId);
  if (registro.status && registro.status !== anterior.status) {
    await inserir(tx, 'historico-status', { ownerId: owner, recurso: nome, registroId: registro.id,
      anterior: anterior.status || null, atual: registro.status, projetoId: nome === 'projetos' ? registro.id : registro.projetoId ?? null });
  }
  await auditar(tx, owner, anterior.id ? 'ATUALIZAR' : 'CRIAR', nome, registro.id);
  if (nome === 'atividades') links.produtosUtilizados = (await produtosUtilizados(tx, owner, [registro.id])).get(registro.id) || [];
  return { ...dto(nome, registro), ...links };
}

export async function arquivar(nome, owner, identificador) {
  if (recurso(nome).somenteLeitura && nome !== 'anexos') invalido('O histórico deste recurso é preservado.');
  await banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const registro = await obter(tx, nome, owner, identificador);
    for (const [dependente, cfg] of Object.entries(recursos)) {
      if (['historico-status', 'pagamentos'].includes(dependente)) continue;
      for (const [chave, alvo] of Object.entries(cfg.refs || {})) {
        if (alvo !== nome) continue;
        const [vinculo] = await tx`SELECT 1 FROM ${tabela(tx, cfg.tabela)} WHERE owner_id = ${owner}
          AND excluido_em IS NULL AND ${tx(coluna(chave))} = ${identificador} LIMIT 1`;
        if (!vinculo) continue;
        if (nome === 'atividades' && dependente === 'movimentacoes' && !await consumoAtivo(tx, owner, identificador)) continue;
        conflito(`Arquive ou desvincule os registros relacionados em ${dependente}.`);
      }
    }
    for (const [chave, relacao] of Object.entries(relacoes)) {
      if (relacao.alvo !== nome) continue;
      const mapa = await associacoes(tx, chave, owner);
      if ([...mapa.values()].some((lista) => lista.includes(identificador))) conflito('O registro está vinculado a uma atividade ou etapa ativa.');
    }
    if (nome === 'produtos') {
      const [uso] = await tx`SELECT 1 FROM ${tabela(tx, 'atividades_produtos')} uso
        JOIN ${tabela(tx, 'atividades')} a ON a.id = uso.atividade_id
        WHERE uso.owner_id = ${owner} AND uso.produto_id = ${identificador} AND a.excluido_em IS NULL LIMIT 1`;
      if (uso) conflito('O produto está vinculado a uma atividade ativa.');
    }
    if (nome === 'pecas') {
      const [aberto] = await tx`SELECT id FROM ${tabela(tx, 'trabalhos')}
        WHERE owner_id = ${owner} AND peca_id = ${identificador} AND finalizado_em IS NULL`;
      if (aberto) conflito('Finalize o trabalho em andamento antes de arquivar a peça.');
    }
    if (nome === 'despesas') {
      const pagamentos = await porVinculo(tx, 'pagamentos', owner, 'despesaId', identificador);
      for (const p of pagamentos) await atualizar(tx, 'pagamentos', owner, p.id, { excluidoEm: new Date() });
    }
    await atualizar(tx, nome, owner, identificador, { excluidoEm: new Date() });
    if (nome === 'manutencoes') await atualizarManutencao(tx, owner, registro.ferramentaId);
    await auditar(tx, owner, 'ARQUIVAR', nome, identificador);
  });
}

export async function excluirDefinitivamente(nome, owner, identificador) {
  const { tabela: nomeTabela, somenteLeitura, conflitoExclusao = 'Este registro tem vínculos com outros cadastros.' } = recurso(nome);
  if (somenteLeitura) ausente();
  try {
    await banco().begin(async (tx) => {
      await bloquear(tx, owner);
      const registro = await obter(tx, nome, owner, identificador);
      if (nome === 'produtos') {
        const movimentacoes = tabela(tx, 'movimentacoes_estoque');
        const [entrada, outra] = await tx`SELECT id, tipo, despesa_id, atividade_id, excluido_em FROM ${movimentacoes}
          WHERE owner_id = ${owner} AND produto_id = ${identificador} LIMIT 2`;
        if (outra || (entrada && (entrada.tipo !== 'ENTRADA' || entrada.despesa_id || entrada.atividade_id || entrada.excluido_em))) {
          conflito(conflitoExclusao);
        }
        if (entrada) {
          await tx`DELETE FROM ${movimentacoes} WHERE owner_id = ${owner} AND id = ${entrada.id}`;
          await auditar(tx, owner, 'EXCLUIR', 'movimentacoes', entrada.id);
        }
      }
      if (nome === 'despesas') {
        const pagamentos = await tx`DELETE FROM ${tabela(tx, 'pagamentos')}
          WHERE owner_id = ${owner} AND despesa_id = ${identificador} RETURNING id`;
        for (const p of pagamentos) await auditar(tx, owner, 'EXCLUIR', 'pagamentos', p.id);
      }
      if (nome === 'projetos') {
        await tx`UPDATE ${tabela(tx, 'historico_status')} SET projeto_id = NULL
          WHERE owner_id = ${owner} AND projeto_id = ${identificador}`;
      }
      for (const [chave, relacao] of Object.entries(relacoes)) {
        if (relacao.recurso === nome) await substituir(tx, chave, identificador, []);
      }
      await tx`DELETE FROM ${tabela(tx, nomeTabela)} WHERE owner_id = ${owner} AND id = ${identificador}`;
      if (nome === 'manutencoes') await atualizarManutencao(tx, owner, registro.ferramentaId);
      await auditar(tx, owner, 'EXCLUIR', nome, identificador);
    });
  } catch (erro) {
    if (erro.code === '23503') conflito(conflitoExclusao);
    throw erro;
  }
}
