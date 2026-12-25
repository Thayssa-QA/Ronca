# API REST

Envie `Authorization: Bearer <token>` aos endpoints protegidos. As rotas seguem o prefixo `/api`. Na Vercel, o contrato OpenAPI fica em `/api/openapi.json`. Consulte `/api/saude` para verificar se as tabelas estão acessíveis. Datas usam `AAAA-MM-DD`, horários locais usam `HH:mm`, e instantes de auditoria são ISO 8601. Valores monetários são transmitidos como números JSON em BRL.

## Conta

| Método | Rota | Operação |
|---|---|---|
| GET | `/api/auth/configuracao` | Informa se cadastro e demonstração estão habilitados |
| POST | `/api/auth/cadastro` | Cria conta com `nome`, `email` e `senha` |
| POST | `/api/auth/login` | Autentica com `email` e `senha` |
| GET | `/api/auth/me` | Retorna nome, e-mail e perfil da conta |
| PATCH | `/api/auth/me` | Atualiza `nome` e, opcionalmente, `senhaAtual` e `novaSenha` |

Cadastro e login retornam `token` e `usuario`. As contas têm catálogos iniciais e dados isolados pelo identificador do proprietário.

## Operações sobre registros

| Método | Rota | Operação |
|---|---|---|
| GET | `/api/recursos` | Enumera os recursos, filtros de vínculo e campo de período |
| GET | `/api/{recurso}` | Lista registros visíveis da conta |
| GET | `/api/{recurso}/{id}` | Consulta detalhes |
| POST | `/api/{recurso}` | Cria um registro quando o recurso permite edição |
| PATCH | `/api/{recurso}/{id}` | Aplica alterações parciais em JSON |
| DELETE | `/api/{recurso}/{id}` | Arquiva o registro quando seus vínculos permitem |

Listagens retornam `itens`, `pagina`, `tamanho` e `total`. Use `pagina` a partir de 0 e `tamanho` até 100. `q` pesquisa campos de texto. Os campos de vínculo permitem filtros exatos, assim como `status`, `prioridade`, `fase`, `tipo`, `propriedade` e `destinacao` nos recursos que os possuem. `de` e `ate` são limites inclusivos. Atividades também aceitam `pecaId` e `ferramentaId`; produtos aceitam `baixo=true`.

O campo `versao` retornado no JSON pode acompanhar uma alteração para detectar gravações concorrentes. O servidor administra timestamps, saldos, custos calculados, tempo efetivo e identificadores. Operações válidas retornam 200, 201 ou 204. Dados inválidos retornam 400, arquivos grandes retornam 413, e formatos de arquivo incompatíveis retornam 415. Conflitos de vínculo, versão ou saldo retornam 409. Acesso exige um JWT válido e registros invisíveis para a conta são tratados como 404.

| Recurso | Campos principais de gravação |
|---|---|
| `veiculos` | `marca`, `modelo`, `ano`, `placa`, `quilometragem`, `corOriginal`, `corPretendida`, `dataAquisicao`, `valorAquisicao` |
| `projetos` | `nome`, `veiculoId`, `inicio`, `previsao`, `orcamento`, `valorHora`, `descricao`, `status` |
| `pecas` | `nome`, `codigo`, `projetoId`, `categoriaId`, `marca`, `dataCompra`, `quantidadeCompra`, `valorCompra`, `localizacao`, `conservacao`, `problemas`, `servicos`, `prioridade`, `custoEstimado`, `custoRealizado`, `previsao`, `conclusao`, `status` |
| `atividades` | `projetoId`, `tipoServicoId`, `data`, `inicio`, `termino`, `intervaloMinutos`, `descricao`, `pecaIds`, `ferramentaIds`, `produtosUtilizados`, `responsavel`, `maoObraPropria`, `problemas`, `ajustes`, `observacoes` |
| `etapas` | `nome`, `projetoId`, `pecaId`, `tipoServicoId`, `inicio`, `prazo`, `prioridade`, `status`, `peso`, `complexidade`, `minutosEstimados`, `minutosRealizados`, `dependenciaIds`, `descricao` |
| `pendencias` | `nome`, `projetoId`, `etapaId`, `inicio`, `prazo`, `descricao`, `status`, `prioridade` |
| `checklists` | `etapaId` ou `pendenciaId`, `descricao`, `concluido` |
| `produtos` | `nome`, `marca`, `categoriaId`, `unidade`, `fornecedorId`, `dataCompra`, `validade`, `estoqueMinimo`, `observacoes` |
| `ferramentas` | `nome`, `marca`, `modelo`, `categoriaId`, `propriedade`, `valorAquisicao`, `dataAquisicao`, `conservacao`, `quantidade`, `localizacao`, `frequencia`, `ultimaManutencao`, `proximaManutencao`, `observacoes` |
| `manutencoes` | `ferramentaId`, `data`, `proxima`, `descricao`, `custo`, `despesaId` |
| `fornecedores` | `nome`, `contato`, `telefone`, `email`, `documento`, `endereco`, `observacoes` |
| `despesas` | `descricao`, `categoriaId`, `projetoId`, `pecaId`, `data`, `quantidade`, `valorUnitario`, `fornecedorId`, `formaPagamento`, `status`, `dataPagamento`, `destinacao` |
| `categorias-pecas`, `categorias-produtos`, `categorias-ferramentas`, `tipos-servicos` | `nome`, `descricao` |
| `categorias-despesas` | `nome`, `descricao`, `natureza` |
| `pagamentos`, `consumos`, `historico-status`, `auditoria` | Consulta dos registros gerados pelo sistema |
| `movimentacoes`, `anexos` | Consulta e operações específicas descritas abaixo |

O campo `ano` de veículos aceita um número inteiro ou uma string de quatro dígitos entre 1886 e 2200. A API retorna o ano como número.

Os status de projeto são `NAO_INICIADA`, `EM_ANDAMENTO`, `PAUSADA`, `CONCLUIDA`, `CANCELADA`.

Os status de peça são `AGUARDANDO_AVALIACAO`, `AGUARDANDO_COMPRA`, `PENDENTE_RESTAURACAO`, `EM_RESTAURACAO`, `NECESSITA_AJUSTES`, `AGUARDANDO_INSTALACAO`, `RESTAURADA`, `SUBSTITUIDA`, `FINALIZADA`.

O campo `codigo` de peças é opcional. Para remover um código existente, envie `"codigo": null` no `PATCH`. Códigos preenchidos continuam únicos entre as peças ativas de um mesmo projeto.

As etapas e pendências usam `A_FAZER`, `EM_ANDAMENTO`, `AGUARDANDO_MATERIAL`, `NECESSITA_AJUSTES`, `EM_REVISAO`, `CONCLUIDO`. As prioridades são `NORMAL`, `BAIXA`, `ALTA`, `URGENTE`. O peso vai de 1 a 100 e a complexidade de 1 a 10.

Classifique as ferramentas como `PROPRIA`, `ALUGADA`, `EMPRESTADA`. As despesas usam os status `PREVISTA`, `PENDENTE`, `PAGA`. A destinação é `DIRETA` ou `ESTOQUE`. As naturezas financeiras disponíveis são `PECAS`, `MATERIAIS`, `FERRAMENTAS`, `MAO_DE_OBRA`, `OUTRAS`.

## Exclusão de cadastros

`DELETE /api/{recurso}/{id}/definitivo` exclui um cadastro editável da conta autenticada e registra a operação na auditoria. A exclusão de uma despesa remove também os pagamentos gerados por ela. A exclusão de um produto permite remover uma única entrada inicial de estoque sem vínculo. As remoções ocorrem na mesma transação. Outros registros que dependem do cadastro, como um projeto de um veículo ou uma entrada de estoque vinculada à despesa, resultam em `409`. A rota padrão `DELETE /api/{recurso}/{id}` arquiva o registro.

## Cadastro rápido e trabalhos

`POST /api/projetos/novo-carro` recebe `marca`, `modelo` e `ano` e cria o veículo e o projeto de restauração na mesma transação. Peças, ferramentas e produtos recebem a categoria **Sem categoria** quando a categoria é omitida no cadastro. A criação de um produto aceita `estoqueInicial` para registrar uma entrada na mesma transação.

`POST /api/trabalhos` recebe `pecaId`, uma `chave` UUID, `descricao` opcional e `antesId` opcional. A foto deve ser um anexo da peça com a fase `ANTES`. Repetir a mesma operação com a mesma chave retorna o trabalho existente.

`POST /api/trabalhos/{id}/finalizar` aceita `depoisId` opcional de uma foto da peça na fase `DEPOIS` e registra o horário de término. `GET /api/trabalhos` lista os trabalhos com os filtros `pecaId` e `emAndamento`, e retorna os horários em `iniciadoEm` e `finalizadoEm`. Os IDs das duas fotos dão acesso aos arquivos pelas rotas de anexos.

Para sincronizar trabalhos feitos offline, o início aceita `iniciadoEm` e a finalização aceita `finalizadoEm` no formato UTC de `Date.toISOString()`. Para repetir o envio de uma foto, informe o mesmo UUID em `chaveEnvio` em `POST /api/anexos/envios`. Se a foto já tiver sido registrada com os mesmos metadados, a resposta contém `anexo`.

`POST /api/anexos/links-fotos` recebe de 1 a 24 IDs em `ids` e devolve `fotos` com o `id` e uma `url` assinada para cada imagem disponível da conta. A interface solicita em lote as fotos que ainda faltam no cache.

`GET /api/trabalhos/calendario` retorna `inicio`, `fim`, `anoAtual`, `primeiroAno` e `dias` para a conta autenticada. Cada dia com registros contém `data`, a contagem de `trabalhos` iniciados no fuso America/Recife e a de registros ativos no `diario`. Use `ano=AAAA` para consultar um ano civil. A consulta padrão cobre os últimos 365 dias.

## Estoque

`GET /api/produtos` aceita `grupo=pintura`, `grupo=lixas` ou `grupo=limpeza` junto com a busca e os demais filtros. O grupo é identificado no nome do produto (ou na marca para WD-40), com a categoria cadastrada como segunda opção.

`POST /api/movimentacoes` aceita `produtoId`, `tipo`, `quantidade`, `valorUnitario`, `despesaId`, `atividadeId`, `data` e `observacoes`. Para `ENTRADA`, informe o valor unitário e, quando aplicável, a despesa da compra. Para `SAIDA`, informe o produto e a quantidade. Para `CONSUMO`, informe a atividade. A data e o projeto do consumo vêm da atividade. Para repetir uma solicitação sem registrar outra movimentação, envie o mesmo cabeçalho `Idempotency-Key` com os mesmos dados. A chave deve ter de 16 a 64 caracteres alfanuméricos ou hífens.

```json
{
  "produtoId": 14,
  "tipo": "CONSUMO",
  "quantidade": 0.75,
  "atividadeId": 10,
  "observacoes": "Aplicação no paralama"
}
```

`POST /api/movimentacoes/{id}/estorno` reverte um consumo. A repetição retorna o estorno existente. O valor unitário médio ponderado do estoque é recalculado nas entradas, com arredondamento monetário de dois decimais.

Em atividades, `produtosUtilizados` aceita até 100 objetos com `produtoId` e `quantidade` positiva em unidades de estoque, com até quatro casas decimais. Salvar a atividade mantém o saldo de estoque. As respostas incluem `quantidadeBaixada` e `quantidadePendente` por produto. A quantidade pendente é retornada como texto decimal.

`POST /api/atividades/{id}/baixa-estoque` registra um consumo para o `produtoId` escolhido. Envie a `quantidade` pendente retornada pela atividade e o mesmo `Idempotency-Key` se precisar repetir a solicitação. A baixa só é feita se a quantidade pendente corresponder à solicitada e houver saldo suficiente. Se o consumo for estornado, a quantidade volta a ficar pendente na atividade.

## Importação de notas fiscais

`POST /api/importacoes/notas` recebe um objeto `{ "itens": [...] }` com até 50 itens revisados. Envie um UUID no cabeçalho `Idempotency-Key`. A repetição com a mesma chave e os mesmos dados devolve os registros criados na primeira solicitação.

Cada item exige `tipo` (`ferramentas`, `pecas` ou `produtos`), `nome`, `categoriaId`, `dataCompra`, `quantidade` e `valorUnitario`. Informe também `projetoId` para peças e `unidade` para produtos. `marca` e o `codigo` da peça são opcionais. As ferramentas aceitam quantidades inteiras. O Ronca grava o preço por unidade em `valorAquisicao` no cadastro da ferramenta. Os valores unitários têm duas casas decimais.

A operação cria todos os cadastros em uma transação e registra uma entrada de estoque para cada produto. Em caso de sucesso, retorna `201` com `{ "registros": [{ "tipo": "produtos", "id": 1 }] }`.

## Arquivos

A API libera uploads de até 20 MB para JPEG, PNG, GIF, WebP e PDF. Os bytes vão diretamente do navegador ao bucket privado do Supabase.

1. Faça `POST /api/anexos/envios` com os metadados. A resposta contém uma `url` assinada e um `ticket` de confirmação.
2. Envie o arquivo por `PUT` à `url`, com o `Content-Type` declarado. Esse envio usa a autorização da URL assinada.
3. Faça `POST /api/anexos` com `{"ticket":"..."}` e o JWT da aplicação. O servidor verifica o objeto e cria o registro. Repetir a confirmação retorna o mesmo registro.

```json
{
  "projetoId": 2,
  "pecaId": 3,
  "data": "2026-12-14",
  "fase": "ANTES",
  "nome": "Paralama antes da restauração.webp",
  "tipo": "image/webp",
  "tamanho": 125734
}
```

`etapaId`, `atividadeId` e `despesaId` são vínculos opcionais adicionais. As fases aceitas são `GERAL`, `ANTES`, `DURANTE`, `DEPOIS`, `DANO`, `DOCUMENTO`, `NOTA_FISCAL` e `MANUAL`. `GET /api/anexos/{id}/arquivo` valida o JWT e a conta proprietária, depois redireciona para uma URL assinada por 60 segundos. O arquivamento oculta o metadado e o download, e preserva o objeto no armazenamento.

## Indicadores e relatórios

`GET /api/dashboard` retorna totais, séries cronológicas, rankings, distribuição por categoria, calendário, cronograma, progresso por projeto e atividades recentes.

`GET /api/relatorios/{tipo}/exportar?formato=pdf` exporta `financeiro`, `horas`, `materiais`, `ferramentas`, `pendentes`, `restauradas`, `evolucao` ou `historico`. Use `formato=csv` para CSV UTF-8 separado por ponto e vírgula.

Os dois endpoints aceitam os filtros `projetoId`, `veiculoId`, `categoriaId` de peças, `categoriaDespesaId`, `pecaId`, `tipoServicoId`, `de` e `ate`. Cada filtro se aplica aos indicadores e relatórios que usam aquela dimensão. O orçamento contratado permanece integral para os projetos selecionados, ainda que o período do relatório seja parcial.
