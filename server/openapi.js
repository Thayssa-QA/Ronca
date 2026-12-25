import { recursos, campo, relacoes, gruposProdutos } from './recursos.js';
import { titulos } from './relatorios.js';

const resposta = (descricao) => ({ description: descricao });
const seg = [{ jwt: [] }];
const formato = {
  id: { type: 'integer', format: 'int64' }, inteiro: { type: 'integer' }, booleano: { type: 'boolean' },
  moeda: { type: 'number' }, quantidade: { type: 'number' }, data: { type: 'string', format: 'date' },
  ano: { oneOf: [{ type: 'integer', minimum: 1886, maximum: 2200 }, { type: 'string', pattern: '^[0-9]{4}$' }] },
};

function rotaEscrita(summary, schema, status = 201) {
  return { summary, security: seg, requestBody: { required: true, content: { 'application/json': { schema } } },
    responses: { [status]: resposta('Sucesso'), 400: resposta('Requisição inválida'), 401: resposta('Autenticação necessária'),
      404: resposta('Vínculo não encontrado'), 409: resposta('Conflito') } };
}

function objeto(propriedades) { return { type: 'object', properties: propriedades }; }

const texto = { type: 'string' };
const uuid = { type: 'string', format: 'uuid' };
const horario = { type: 'string', format: 'date-time' };
const decimalNota = { oneOf: [formato.moeda, texto] };
const quantidadeUtilizada = { oneOf: [formato.quantidade, texto] };
const produtoUtilizado = {
  ...objeto({ produtoId: formato.id, quantidade: quantidadeUtilizada }),
  required: ['produtoId', 'quantidade'],
};
const itemNota = {
  ...objeto({
    tipo: { type: 'string', enum: ['ferramentas', 'pecas', 'produtos'] },
    nome: texto, marca: texto, dataCompra: formato.data, quantidade: decimalNota, valorUnitario: decimalNota,
    categoriaId: formato.id, projetoId: formato.id, codigo: texto, unidade: texto,
  }),
  required: ['tipo', 'nome', 'dataCompra', 'quantidade', 'valorUnitario', 'categoriaId'],
};

export function openapi() {
  const partes = {
    '/api/auth/login': { post: { ...rotaEscrita('Autenticar conta', objeto({ email: { type: 'string' }, senha: { type: 'string' } }), 200), security: [] } },
    '/api/auth/cadastro': { post: { ...rotaEscrita('Cadastrar conta', objeto({ nome: { type: 'string' }, email: { type: 'string' }, senha: { type: 'string' } })), security: [] } },
    '/api/auth/me': { get: { summary: 'Consultar conta', security: seg, responses: { 200: resposta('Sucesso') } },
      patch: rotaEscrita('Editar conta', objeto({ nome: { type: 'string' }, senhaAtual: { type: 'string' }, novaSenha: { type: 'string' } }), 200) },
    '/api/dashboard': { get: { summary: 'Indicadores das restaurações', security: seg, responses: { 200: resposta('Sucesso') } } },
    '/api/projetos/novo-carro': { post: rotaEscrita('Cadastrar carro com seu projeto de restauração', {
      ...objeto({ marca: texto, modelo: texto, ano: formato.ano }), required: ['marca', 'modelo', 'ano'],
    }) },
    '/api/trabalhos': {
      get: { summary: 'Listar trabalhos da restauração', security: seg,
        parameters: ['pecaId', 'emAndamento', 'pagina', 'tamanho'].map((name) => ({ in: 'query', name,
          schema: name === 'emAndamento' ? formato.booleano : formato.inteiro })), responses: { 200: resposta('Página de trabalhos') } },
      post: rotaEscrita('Iniciar trabalho em uma peça', {
        ...objeto({ pecaId: formato.id, antesId: formato.id, descricao: texto, chave: uuid, iniciadoEm: horario }),
        required: ['pecaId', 'chave'],
      }),
    },
    '/api/trabalhos/calendario': {
      get: { summary: 'Contagem diária de trabalhos iniciados e registros no diário', security: seg,
        parameters: [{ in: 'query', name: 'ano', schema: { type: 'string', pattern: '^[0-9]{4}$' },
          description: 'Ano civil. Quando omitido, consulta os últimos 365 dias.' }],
        responses: { 200: resposta('Período e contagens diárias') } },
    },
    '/api/trabalhos/{id}/finalizar': {
      parameters: [{ in: 'path', name: 'id', required: true, schema: formato.id }],
      post: rotaEscrita('Finalizar trabalho em uma peça', objeto({ depoisId: formato.id, finalizadoEm: horario }), 200),
    },
    '/api/anexos/envios': { post: rotaEscrita('Obter um endereço assinado para envio de anexo', objeto({
      projetoId: formato.id, pecaId: formato.id, etapaId: formato.id, atividadeId: formato.id, despesaId: formato.id,
      nome: { type: 'string' }, fase: { type: 'string' }, data: formato.data, tipo: { type: 'string' }, tamanho: formato.id, chaveEnvio: uuid,
    })) },
    '/api/anexos/links-fotos': { post: rotaEscrita('Autorizar a leitura de fotos em lote', {
      ...objeto({ ids: { type: 'array', items: formato.id, minItems: 1, maxItems: 24 } }), required: ['ids'],
    }, 200) },
    '/api/anexos/{id}/arquivo': { get: { summary: 'Baixar arquivo por endereço assinado', security: seg,
      parameters: [{ in: 'path', name: 'id', required: true, schema: formato.id }], responses: { 302: resposta('Redirecionamento assinado') } } },
    '/api/movimentacoes/{id}/estorno': { post: { summary: 'Estornar consumo', security: seg,
      parameters: [{ in: 'path', name: 'id', required: true, schema: formato.id }], responses: { 200: resposta('Sucesso') } } },
    '/api/atividades/{id}/baixa-estoque': { post: {
      ...rotaEscrita('Baixar a quantidade pendente de um produto utilizado', produtoUtilizado),
      parameters: [{ in: 'path', name: 'id', required: true, schema: formato.id },
        { in: 'header', name: 'Idempotency-Key', schema: texto }],
    } },
    '/api/importacoes/notas': { post: {
      ...rotaEscrita('Cadastrar itens revisados de uma nota fiscal', {
        ...objeto({ itens: { type: 'array', minItems: 1, maxItems: 50, items: itemNota } }), required: ['itens'],
      }),
      parameters: [{ in: 'header', name: 'Idempotency-Key', required: true, schema: { type: 'string', format: 'uuid' } }],
    } },
    '/api/relatorios/{tipo}/exportar': { get: { summary: 'Exportar relatório', security: seg,
      parameters: [{ in: 'path', name: 'tipo', required: true, schema: { type: 'string', enum: Object.keys(titulos) } },
        { in: 'query', name: 'formato', schema: { type: 'string', enum: ['csv', 'pdf'] } }],
      responses: { 200: resposta('PDF ou CSV') } } },
  };
  for (const [nome, r] of Object.entries(recursos)) {
    const parametros = ['pagina', 'tamanho', 'q', ...Object.keys(r.refs || {}), ...(r.data ? ['de', 'ate'] : [])];
    const parametrosLista = parametros.map((p) => ({ in: 'query', name: p,
      schema: p.endsWith('Id') || ['pagina', 'tamanho'].includes(p) ? formato.inteiro : { type: 'string' } }));
    if (nome === 'produtos') parametrosLista.push({ in: 'query', name: 'grupo',
      schema: { type: 'string', enum: Object.keys(gruposProdutos) } });
    partes['/api/' + nome] = {
      get: { summary: 'Listar ' + nome, security: seg, parameters: parametrosLista, responses: { 200: resposta('Página de registros') } },
    };
    const detalhes = {
      parameters: [{ in: 'path', name: 'id', required: true, schema: formato.id }],
      get: { summary: 'Consultar registro', security: seg, responses: { 200: resposta('Sucesso'), 404: resposta('Registro não encontrado') } },
    };
    const props = {};
    for (const [chave, def] of Object.entries(r.campos)) {
      const info = campo(def);
      if (info.calculado || info.oculto) continue;
      props[chave] = formato[info.tipo] || { type: 'string', ...(info.opcoes ? { enum: info.opcoes.split(' ') } : {}) };
    }
    for (const [chave, rel] of Object.entries(relacoes)) if (rel.recurso === nome) props[chave] = { type: 'array', items: formato.id };
    if (nome === 'atividades') props.produtosUtilizados = { type: 'array', maxItems: 100, items: produtoUtilizado };
    if (!r.somenteLeitura) {
      partes['/api/' + nome].post = rotaEscrita('Criar registro',
        objeto(nome === 'produtos' ? { ...props, estoqueInicial: formato.quantidade } : props));
      detalhes.patch = rotaEscrita('Editar registro', objeto({ ...props, versao: formato.inteiro }), 200);
      partes['/api/' + nome + '/{id}/definitivo'] = { parameters: detalhes.parameters,
        delete: { summary: 'Excluir cadastro definitivamente', security: seg, responses: {
          204: resposta('Excluído'), 404: resposta('Registro não encontrado'), 409: resposta('Registro vinculado'),
        } } };
    }
    if (!r.somenteLeitura || nome === 'anexos') {
      detalhes.delete = { summary: 'Arquivar registro', security: seg, responses: { 204: resposta('Arquivado') } };
    }
    partes['/api/' + nome + '/{id}'] = detalhes;
  }
  partes['/api/anexos'].post = rotaEscrita('Confirmar o envio de um anexo', objeto({ ticket: { type: 'string' } }));
  partes['/api/movimentacoes'].post = rotaEscrita('Registrar movimentação', objeto({ produtoId: formato.id,
    tipo: { type: 'string', enum: ['ENTRADA', 'SAIDA', 'CONSUMO'] }, quantidade: formato.quantidade, valorUnitario: formato.moeda,
    despesaId: formato.id, atividadeId: formato.id, data: formato.data, observacoes: { type: 'string' } }));
  return { openapi: '3.0.3', info: { title: 'Ronca Oficina', version: '1.0.0' },
    components: { securitySchemes: { jwt: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } }, paths: partes };
}
