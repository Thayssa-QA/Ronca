# Ronca Oficina

Sistema de gestão de restaurações automotivas com interface em português do Brasil, moeda BRL e fuso horário America/Recife. O frontend usa React e Vite. A API usa Java 21, Spring Boot, Spring Security, JWT, JPA/Hibernate e PostgreSQL com migrations Flyway. Fotografias e PDFs ficam no volume de arquivos, com metadados e vínculos no PostgreSQL.

## Executar em desenvolvimento

Use Java 21, Maven 3.9+, Node.js 22.12+ e PostgreSQL 16 ou compatível.

1. Crie o usuário e o banco a partir de uma sessão do PostgreSQL com permissão de administração. Escolha uma senha própria.

   ```sql
   CREATE ROLE ronca LOGIN PASSWORD 'sua-senha-local';
   CREATE DATABASE ronca OWNER ronca;
   ```

2. Copie [.env.example](.env.example) para `.env`. Defina `RONCA_DB_PASSWORD` e substitua o valor de `RONCA_JWT_SECRET` pela saída de `openssl rand -hex 32`. Use um segredo diferente por ambiente.
   O [script de preparação do banco](scripts/postgres-local.sql) também cria o usuário e o banco quando eles ainda não existem. Exporte `RONCA_DB_PASSWORD` e rode `psql -d postgres -f scripts/postgres-local.sql` com uma conta administradora.

3. Na raiz do código-fonte, inicie o backend.

   ```bash
   set -a
   source .env
   set +a
   mvn -f backend/pom.xml spring-boot:run
   ```

4. Em outro terminal, inicie o frontend.

   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

Abra [a interface local](http://127.0.0.1:5173/). Crie uma conta, cadastre um veículo e depois crie o projeto. O Swagger está em [Swagger UI](http://localhost:8080/swagger-ui/index.html) e o contrato em [OpenAPI JSON](http://localhost:8080/v3/api-docs).

O cadastro público pode ser desabilitado com `RONCA_REGISTRATION=false` depois de criar as contas desejadas. O token expira em oito horas. Cada conta tem seu próprio conjunto de projetos, cadastros e anexos. O nome do responsável registrado no diário é um campo do diário.

## Dados de demonstração

Antes da primeira inicialização, defina `RONCA_DEMO=true` e escolha uma senha em `RONCA_DEMO_PASSWORD` com pelo menos 10 caracteres. Entre com o e-mail `demo@ronca.local` e essa senha. O carregador cria uma conta com três veículos, projetos, etapas com dependências, gastos, compras, estoque, diário e fotos de exemplo. Ele preserva a conta demonstrativa existente nos próximos reinícios. A variável de senha é usada na criação inicial. Use um banco separado para demonstração.

## Docker com PostgreSQL externo

O [Dockerfile](Dockerfile) compila React e Spring Boot, inclui o frontend no JAR e inicia a aplicação como usuário sem privilégios. Continue executando o PostgreSQL no host. No Docker Desktop, ou no Docker com suporte a `host-gateway`, use `host.docker.internal` no endereço da conexão. O banco precisa aceitar conexões do endereço de origem do container conforme a configuração local de rede e do PostgreSQL.

```bash
docker build -t ronca-oficina .
docker volume create ronca-arquivos
docker run --name ronca-oficina -d \
  --env-file .env \
  --add-host=host.docker.internal:host-gateway \
  -e RONCA_DB_URL=jdbc:postgresql://host.docker.internal:5432/ronca \
  -e RONCA_STORAGE=/app/uploads \
  -v ronca-arquivos:/app/uploads \
  -p 127.0.0.1:8080:8080 ronca-oficina
```

Na configuração Linux com rede do host, substitua `--add-host`, a URL acima e `-p` por `--network host`. Nesse caso, o endereço `localhost` da variável do arquivo de ambiente resolve para o host. Use [a aplicação empacotada](http://localhost:8080/) e preserve tanto o banco quanto o volume de arquivos nas rotinas de backup. Se o navegador for acessar a API por outra origem, configure a lista explícita em `RONCA_ORIGINS`.

## Fluxos de trabalho

- Planeje as etapas das peças com prazo, dependências, peso e complexidade. O Kanban aceita arrastar cartões ou alterar seu status pelo seletor. Etapas e pendências têm checklists próprios.
- Registre as horas do diário com intervalo, peças e ferramentas. Use a ação **Consumo da atividade** para baixar materiais. O histórico de estoque preserva o preço unitário aplicado na baixa e o estorno repõe o saldo.
- Para compras de materiais destinados ao estoque, registre a despesa com destinação **Compra para estoque** e vincule o lançamento ao registrar a entrada. Para um insumo aplicado diretamente e sem trânsito no estoque, selecione **Aplicação direta no projeto**. A despesa vinculada e a entrada precisam ter o mesmo valor total.
- O caixa usa a data do pagamento. O custo do projeto soma despesas diretas incorridas, materiais efetivamente consumidos e mão de obra própria estimada. A taxa própria é definida por projeto e registrada na atividade quando ela é criada. O valor informado no cadastro da peça serve para acompanhamento da peça. Os valores consolidados usam os lançamentos e consumos associados.
- O avanço geral considera a soma de `peso × complexidade` das etapas concluídas dividida pela soma das etapas incluídas no filtro. Quando já existe progresso, a projeção usa a divisão do custo acumulado pelo progresso e mantém o mínimo do custo atual somado às despesas previstas. O tempo de uma atividade com várias peças é rateado nas classificações por peça e categoria.
- Na galeria, vincule fotos a um projeto, peça, etapa ou atividade. Use as fases **Antes** e **Depois** para comparar fotos. Comprovantes e manuais são aceitos em PDF. A data de compra, registros de desembolso e eventos do diário são tratados como datas locais.
- Use os filtros de relatórios para exportar PDF ou CSV. A documentação descreve as regras e as rotas. [Documentação da API](docs/api.md)

## Testes

```bash
mvn -f backend/pom.xml test
npm --prefix frontend run build
```

Crie um banco PostgreSQL separado e vazio, por exemplo `ronca_test`, para os testes de integração. Eles gravam dados fictícios nesse banco.

```bash
RONCA_TEST_DB_URL=jdbc:postgresql://localhost:5432/ronca_test \
RONCA_TEST_DB_USER=ronca RONCA_TEST_DB_PASSWORD='sua-senha-local' \
mvn -f backend/pom.xml test
```

A suíte cobre cálculo da jornada, progresso ponderado, estoque concorrente, estorno, baixa e reabertura de despesas, controle de versão, checklists, exportação e isolamento entre contas.

## Estrutura

- [Frontend React](frontend/src)
- [Backend Java](backend/src/main/java/br/com/ronca)
- [Migrations PostgreSQL](backend/src/main/resources/db/migration)
- [Diagrama entidade-relacionamento](docs/modelagem.md)
- [Contrato REST e exemplos](docs/api.md)
- [Testes automatizados](backend/src/test/java/br/com/ronca)
