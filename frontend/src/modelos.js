import { hoje } from './api.js';

export const rotulos = {
  NAO_INICIADA: 'Não iniciada', EM_ANDAMENTO: 'Em andamento', PAUSADA: 'Pausada', CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada',
  AGUARDANDO_AVALIACAO: 'Aguardando avaliação', AGUARDANDO_COMPRA: 'Aguardando compra', PENDENTE_RESTAURACAO: 'Pendente de restauração',
  EM_RESTAURACAO: 'Em restauração', NECESSITA_AJUSTES: 'Necessita de ajustes', AGUARDANDO_INSTALACAO: 'Aguardando instalação',
  RESTAURADA: 'Restaurada', SUBSTITUIDA: 'Substituída', FINALIZADA: 'Finalizada',
  NORMAL: 'Normal', BAIXA: 'Baixa', ALTA: 'Alta', URGENTE: 'Urgente', A_FAZER: 'A fazer', AGUARDANDO_MATERIAL: 'Aguardando material',
  EM_REVISAO: 'Em revisão', CONCLUIDO: 'Concluído', PROPRIA: 'Própria', ALUGADA: 'Alugada', EMPRESTADA: 'Emprestada',
  PREVISTA: 'Prevista', PENDENTE: 'Pendente de pagamento', PAGA: 'Paga',
  ENTRADA: 'Entrada', SAIDA: 'Saída', CONSUMO: 'Consumo', ESTORNO: 'Estorno',
  GERAL: 'Geral', ANTES: 'Antes', DURANTE: 'Durante', DEPOIS: 'Depois', DANO: 'Dano', DOCUMENTO: 'Documento', NOTA_FISCAL: 'Nota fiscal',
  MANUAL: 'Manual técnico', DIRETA: 'Aplicação direta no projeto', ESTOQUE: 'Compra para estoque', PECAS: 'Peças', MATERIAIS: 'Materiais', FERRAMENTAS: 'Ferramentas e equipamentos', MAO_DE_OBRA: 'Mão de obra',
  OUTRAS: 'Outras despesas', GESTOR: 'Gestor', DEMONSTRACAO: 'Demonstração', ATUALIZAR: 'Atualização', CRIAR: 'Cadastro',
  ARQUIVAR: 'Arquivamento', EXCLUIR: 'Exclusão', ENVIAR: 'Envio',
};

export const rotulo = (valor) => rotulos[valor] || valor || '—';
export const fluxo = ['A_FAZER', 'EM_ANDAMENTO', 'AGUARDANDO_MATERIAL', 'NECESSITA_AJUSTES', 'EM_REVISAO', 'CONCLUIDO'];
export const fases = ['GERAL', 'ANTES', 'DURANTE', 'DEPOIS', 'DANO', 'DOCUMENTO', 'NOTA_FISCAL', 'MANUAL'];
const prioridade = ['NORMAL', 'BAIXA', 'ALTA', 'URGENTE'];
const projetos = ['NAO_INICIADA', 'EM_ANDAMENTO', 'PAUSADA', 'CONCLUIDA', 'CANCELADA'];
const pecas = ['AGUARDANDO_AVALIACAO', 'AGUARDANDO_COMPRA', 'PENDENTE_RESTAURACAO', 'EM_RESTAURACAO', 'NECESSITA_AJUSTES',
  'AGUARDANDO_INSTALACAO', 'RESTAURADA', 'SUBSTITUIDA', 'FINALIZADA'];
const pagamentos = ['PREVISTA', 'PENDENTE', 'PAGA'];

export function campo(chave, label, tipo = 'texto', config = {}) { return { chave, label, tipo, ...config }; }
const txt = (chave, label, requerido = false) => campo(chave, label, 'texto', { requerido });
const area = (chave, label) => campo(chave, label, 'area');
const dia = (chave, label, requerido = false) => campo(chave, label, 'data', { requerido, inicial: requerido ? hoje : '' });
const hr = (chave, label, inicial) => campo(chave, label, 'hora', { requerido: true, inicial });
const inteiro = (chave, label, inicial = 0, limites = {}) => campo(chave, label, 'inteiro', { requerido: true, inicial, ...limites });
const brl = (chave, label) => campo(chave, label, 'moeda', { requerido: true, inicial: 0 });
const qtd = (chave, label, inicial = 0) => campo(chave, label, 'quantidade', { requerido: true, inicial });
export const ref = (chave, label, origem, requerido = false, fixo = false) => campo(chave, label, 'ref', { origem, requerido, fixo });
const multi = (chave, label, origem) => campo(chave, label, 'multi', { origem, inicial: [] });
export const opcao = (chave, label, opcoes, inicial = opcoes[0]) => campo(chave, label, 'opcao', { opcoes, requerido: true, inicial });
const projeto = (fixo = true) => ref('projetoId', 'Projeto', 'projetos', true, fixo);
const peca = (obrigatorio = false, fixo = false) => ref('pecaId', 'Peça', 'pecas', obrigatorio, fixo);
const servico = () => ref('tipoServicoId', 'Tipo de serviço', 'tipos-servicos', true);
const fornecedor = () => ref('fornecedorId', 'Fornecedor', 'fornecedores');
const desc = () => area('descricao', 'Descrição');
const obs = () => area('observacoes', 'Observações');
const prev = () => dia('previsao', 'Previsão de conclusão');
const status = (opcoes) => opcao('status', 'Status', opcoes);
const prio = () => opcao('prioridade', 'Prioridade', prioridade);
const n = () => txt('nome', 'Nome', true);
const titulo = () => txt('descricao', 'Descrição', true);
const comum = (titulo, singular) => ({ titulo, singular, campos: [n(), desc()], colunas: ['nome', 'descricao'] });

export const quantidadePorUnidade = campo('unidade', 'Unidade de estoque', 'texto', {
  requerido: true, placeholder: 'Unidade, 1 folha, 1 L ou 500 mL',
});

export const modelos = {
  projetos: { titulo: 'Projetos', singular: 'projeto', acao: 'Novo projeto', descricao: 'Acompanhe as restaurações e seus orçamentos.',
    campos: [txt('nome', 'Nome do projeto', true), ref('veiculoId', 'Veículo', 'veiculos', true),
      status(projetos), dia('inicio', 'Início'), prev(), brl('orcamento', 'Orçamento previsto'), brl('valorHora', 'Valor estimado por hora'), desc()],
    colunas: ['nome', 'veiculoId', 'status', 'orcamento', 'previsao'], filtros: ['veiculoId', 'status'] },
  veiculos: { titulo: 'Veículos', singular: 'veículo', acao: 'Novo veículo', descricao: 'Cadastro dos veículos vinculados às restaurações.',
    campos: [txt('marca', 'Marca', true), txt('modelo', 'Modelo', true),
      inteiro('ano', 'Ano de fabricação', 1974, { min: 1886, max: 2200, semAgrupamento: true }),
      txt('placa', 'Placa'), inteiro('quilometragem', 'Quilometragem'), txt('corOriginal', 'Cor original'), txt('corPretendida', 'Cor pretendida'),
      dia('dataAquisicao', 'Data de aquisição'), brl('valorAquisicao', 'Valor de aquisição')],
    colunas: ['marca', 'modelo', 'ano', 'placa', 'quilometragem', 'valorAquisicao'] },
  pecas: { titulo: 'Peças', singular: 'peça', acao: 'Nova peça', descricao: 'Acompanhe o estado das suas peças e registre o trabalho em cada uma.',
    campos: [n(), txt('codigo', 'Código'), projeto(), ref('categoriaId', 'Categoria', 'categorias-pecas', true),
      opcao('status', 'Etapa da peça', pecas), prio(),
      txt('marca', 'Marca'), dia('dataCompra', 'Data da compra'),
      campo('quantidadeCompra', 'Quantidade comprada', 'quantidade', { min: 0.0001 }), campo('valorCompra', 'Valor unitário da compra', 'moeda'),
      txt('localizacao', 'Localização no veículo'), txt('conservacao', 'Condição da peça'), brl('custoEstimado', 'Custo estimado'),
      brl('custoRealizado', 'Custo realizado informado'), prev(), dia('conclusao', 'Data de conclusão'),
      area('problemas', 'Problemas encontrados'), area('servicos', 'Serviços necessários')],
    colunas: ['nome', 'codigo', 'projetoId', 'categoriaId', 'status', 'prioridade', 'previsao'], filtros: ['projetoId', 'categoriaId', 'status', 'prioridade'] },
  atividades: { titulo: 'Diário de restauração', singular: 'atividade', acao: 'Nova atividade',
    descricao: 'Registre o trabalho na oficina e consulte a linha do tempo de cada projeto.',
    campos: [campo('descricao', 'Descrição da atividade', 'area', { requerido: true }), projeto(), servico(), dia('data', 'Data da atividade', true), hr('inicio', 'Horário de início', '08:00'),
      hr('termino', 'Horário de término', '12:00'), inteiro('intervaloMinutos', 'Intervalo em minutos', 0, { max: 1439 }), txt('responsavel', 'Responsável', true),
      campo('maoObraPropria', 'Incluir mão de obra própria estimada', 'booleano', { inicial: true }),
      multi('pecaIds', 'Peças trabalhadas', 'pecas'), multi('ferramentaIds', 'Ferramentas utilizadas', 'ferramentas'),
      campo('produtosUtilizados', 'Produtos utilizados', 'produtosUtilizados', { origem: 'produtos', inicial: [] }),
      area('problemas', 'Problemas encontrados'), area('ajustes', 'Ajustes pendentes'), obs()],
    extras: [campo('minutosEfetivos', 'Tempo efetivo', 'duracao')], colunas: ['data', 'descricao', 'projetoId', 'tipoServicoId', 'minutosEfetivos', 'responsavel'],
    filtros: ['projetoId', 'tipoServicoId', 'pecaId', 'ferramentaId'] },
  etapas: { titulo: 'Etapas', singular: 'etapa', acao: 'Nova etapa', descricao: 'Planeje serviços, dependências e prazos por peça.',
    campos: [n(), projeto(), peca(true, true), servico(), status(fluxo), prio(), dia('inicio', 'Início planejado'), dia('prazo', 'Prazo'),
      inteiro('peso', 'Peso', 1, { min: 1, max: 100 }), inteiro('complexidade', 'Complexidade', 1, { min: 1, max: 10 }),
      inteiro('minutosEstimados', 'Tempo previsto (min)'), inteiro('minutosRealizados', 'Tempo realizado (min)'), multi('dependenciaIds', 'Etapas que precisam ser concluídas primeiro', 'etapas'), desc()],
    colunas: ['nome', 'projetoId', 'pecaId', 'status', 'prioridade', 'prazo'], filtros: ['projetoId', 'pecaId', 'tipoServicoId', 'status', 'prioridade'] },
  pendencias: { titulo: 'Pendências', singular: 'pendência', acao: 'Nova pendência', descricao: 'Priorize ajustes e tarefas de acompanhamento.',
    campos: [n(), projeto(), ref('etapaId', 'Etapa relacionada', 'etapas'), status(fluxo), prio(), dia('inicio', 'Início planejado'), dia('prazo', 'Prazo'), desc()],
    colunas: ['nome', 'projetoId', 'etapaId', 'status', 'prioridade', 'prazo'], filtros: ['projetoId', 'etapaId', 'status', 'prioridade'] },
  checklists: { titulo: 'Checklists', singular: 'item de checklist', acao: 'Novo item', descricao: 'Confirme os itens necessários para concluir cada tarefa.',
    campos: [titulo(), ref('etapaId', 'Etapa', 'etapas', false, true), ref('pendenciaId', 'Pendência', 'pendencias', false, true),
      campo('concluido', 'Item concluído', 'booleano', { inicial: false })],
    colunas: ['descricao', 'etapaId', 'pendenciaId', 'concluido'], filtros: ['etapaId', 'pendenciaId'] },
  produtos: { titulo: 'Produtos', singular: 'produto', acao: 'Novo produto', descricao: 'Veja o que você tem e atualize o estoque quando precisar.',
    campos: [n(), txt('marca', 'Marca'), ref('categoriaId', 'Categoria', 'categorias-produtos', true), { ...quantidadePorUnidade, inicial: 'Unidade' },
      fornecedor(), dia('dataCompra', 'Última compra'), dia('validade', 'Validade'), qtd('estoqueMinimo', 'Estoque mínimo'), obs()],
    extras: [campo('quantidadeAdquirida', 'Quantidade adquirida', 'quantidade'), campo('quantidadeDisponivel', 'Saldo disponível', 'quantidade'),
      campo('valorUnitario', 'Custo médio unitário', 'moeda'), campo('estoqueBaixo', 'Estoque baixo', 'alerta')],
    colunas: ['nome', 'categoriaId', 'quantidadeDisponivel', 'unidade', 'valorUnitario', 'estoqueBaixo'], filtros: ['categoriaId', 'fornecedorId', 'baixo'] },
  movimentacoes: { titulo: 'Movimentações de estoque', singular: 'movimentação', acao: 'Nova movimentação',
    descricao: 'Registre entradas, saídas e consumos de materiais nas atividades do diário.',
    campos: [opcao('tipo', 'Tipo de movimentação', ['ENTRADA', 'SAIDA', 'CONSUMO']), ref('produtoId', 'Produto', 'produtos', true),
      qtd('quantidade', 'Quantidade', 1), { ...brl('valorUnitario', 'Valor unitário da entrada'), somente: 'ENTRADA' },
      { ...ref('despesaId', 'Despesa da compra', 'despesas'), somente: 'ENTRADA' },
      { ...ref('atividadeId', 'Atividade vinculada', 'atividades', true), somente: 'CONSUMO' },
      { ...dia('data', 'Data da movimentação', true), exceto: 'CONSUMO' }, obs()],
    colunas: ['data', 'produtoId', 'tipo', 'quantidade', 'valorUnitario', 'atividadeId'], filtros: ['produtoId', 'tipo', 'atividadeId', 'despesaId'],
    imutavel: true, especial: true },
  ferramentas: { titulo: 'Ferramentas', singular: 'ferramenta', acao: 'Nova ferramenta', descricao: 'Encontre suas ferramentas e saiba onde estão guardadas.',
    campos: [n(), txt('marca', 'Marca'), txt('modelo', 'Modelo'), ref('categoriaId', 'Categoria', 'categorias-ferramentas', true),
      opcao('propriedade', 'Propriedade', ['PROPRIA', 'ALUGADA', 'EMPRESTADA']), brl('valorAquisicao', 'Valor unitário'), dia('dataAquisicao', 'Data de aquisição'),
      txt('conservacao', 'Estado de conservação'), inteiro('quantidade', 'Quantidade', 1), txt('localizacao', 'Local de armazenamento'),
      txt('frequencia', 'Frequência de utilização'), dia('ultimaManutencao', 'Última manutenção'), dia('proximaManutencao', 'Próxima manutenção'), obs()],
    colunas: ['nome', 'marca', 'propriedade', 'quantidade', 'valorAquisicao', 'proximaManutencao'], filtros: ['categoriaId', 'propriedade'] },
  manutencoes: { titulo: 'Manutenções', singular: 'manutenção', acao: 'Nova manutenção', descricao: 'Histórico de revisões, reparos e custos.',
    campos: [ref('ferramentaId', 'Ferramenta', 'ferramentas', true), dia('data', 'Data', true), dia('proxima', 'Próxima manutenção'), titulo(),
      brl('custo', 'Custo'), ref('despesaId', 'Lançamento vinculado', 'despesas')],
    colunas: ['data', 'ferramentaId', 'descricao', 'custo', 'proxima'], filtros: ['ferramentaId', 'despesaId'] },
  despesas: { titulo: 'Financeiro', singular: 'despesa', acao: 'Nova despesa', descricao: 'Gerencie os gastos, pagamentos e compromissos da oficina.',
    campos: [titulo(), projeto(), ref('categoriaId', 'Categoria', 'categorias-despesas', true), peca(), fornecedor(),
      dia('data', 'Data da compra', true), qtd('quantidade', 'Quantidade', 1), brl('valorUnitario', 'Valor unitário'),
      txt('formaPagamento', 'Forma de pagamento'), opcao('destinacao', 'Destinação', ['DIRETA', 'ESTOQUE']), status(pagamentos), { ...dia('dataPagamento', 'Data do pagamento'), somenteStatus: 'PAGA' }],
    extras: [campo('valorTotal', 'Valor total', 'moeda')], colunas: ['data', 'descricao', 'projetoId', 'categoriaId', 'valorTotal', 'status'],
    filtros: ['projetoId', 'categoriaId', 'pecaId', 'fornecedorId', 'status', 'destinacao'] },
  pagamentos: { titulo: 'Pagamentos', singular: 'pagamento', descricao: 'Pagamentos gerados pela baixa das despesas.',
    campos: [ref('despesaId', 'Despesa', 'despesas'), dia('data', 'Data'), brl('valor', 'Valor pago'), txt('forma', 'Forma de pagamento')],
    colunas: ['data', 'despesaId', 'valor', 'forma'], filtros: ['despesaId'], imutavel: true },
  fornecedores: { titulo: 'Fornecedores', singular: 'fornecedor', acao: 'Novo fornecedor', descricao: 'Contatos de compras e serviços terceirizados.',
    campos: [n(), txt('contato', 'Contato'), campo('email', 'E-mail', 'email'), txt('telefone', 'Telefone'), txt('documento', 'CPF ou CNPJ'),
      area('endereco', 'Endereço'), obs()],
    colunas: ['nome', 'contato', 'telefone', 'email', 'documento'] },
  'tipos-servicos': comum('Tipos de serviço', 'tipo de serviço'),
  'categorias-pecas': comum('Categorias de peças', 'categoria de peça'),
  'categorias-produtos': comum('Categorias de produtos', 'categoria de produto'),
  'categorias-ferramentas': comum('Categorias de ferramentas', 'categoria de ferramenta'),
  'categorias-despesas': { ...comum('Categorias de despesas', 'categoria de despesa'),
    campos: [n(), opcao('natureza', 'Natureza financeira', ['OUTRAS', 'PECAS', 'MATERIAIS', 'FERRAMENTAS', 'MAO_DE_OBRA']), desc()],
    colunas: ['nome', 'natureza', 'descricao'] },
  auditoria: { titulo: 'Auditoria', singular: 'evento', descricao: 'Histórico de operações desta conta.',
    campos: [campo('criadoEm', 'Data e hora', 'instante'), campo('acao', 'Ação', 'opcao'), txt('recurso', 'Recurso'),
      inteiro('registroId', 'Registro'), area('detalhes', 'Detalhes')], colunas: ['criadoEm', 'acao', 'recurso', 'registroId'], imutavel: true },
  'historico-status': { titulo: 'Histórico de status', singular: 'alteração', descricao: 'Transições registradas durante as restaurações.',
    campos: [campo('criadoEm', 'Data e hora', 'instante'), txt('recurso', 'Recurso'), inteiro('registroId', 'Registro'),
      campo('anterior', 'Anterior', 'opcao'), campo('atual', 'Atual', 'opcao'), projeto()],
    colunas: ['criadoEm', 'recurso', 'registroId', 'anterior', 'atual'], filtros: ['projetoId'], imutavel: true },
};

export function nomeRegistro(rota, item) {
  if (!item) return '—';
  if (rota === 'veiculos') return `${item.marca} ${item.modelo} ${item.ano}`;
  if (rota === 'pecas') return item.codigo?.trim() ? `${item.nome} · ${item.codigo}` : item.nome;
  if (rota === 'atividades') return `${item.descricao} · ${item.data.split('-').reverse().join('/')}`;
  return item.nome || item.descricao || `#${item.id}`;
}
