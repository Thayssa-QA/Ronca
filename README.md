# Ronca Oficina

Gestão de restaurações automotivas em português do Brasil, com moeda BRL e fuso America/Recife. A Vercel entrega a interface React/Vite e a API Node.js no mesmo domínio. O Supabase fornece o PostgreSQL e o bucket privado de arquivos. A API mantém as contas, o JWT e o isolamento entre projetos.

## Publicar na Vercel

### 1. Preparar o Supabase

Crie ou selecione um projeto Supabase. Em **Connect**, copie o endereço do **Transaction pooler** (porta 6543) para o ambiente da API. Para preparar o schema, use o **Session pooler** (porta 5432) ou a conexão direta quando houver IPv6. Substitua o marcador da senha pela senha do PostgreSQL e codifique na URL caracteres reservados, como `@` e `#`. Acrescente `?sslmode=require` à URI quando o Supabase ainda não o incluir. [Conexões PostgreSQL do Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

Em **Storage**, crie um bucket chamado `ronca-anexos` com acesso **Private** e limite de arquivo de pelo menos 20 MB. A API usa a URL do projeto e uma chave secreta, disponível em **Settings → API Keys**. A chave fica nas variáveis da função. [Buckets privados](https://supabase.com/docs/guides/storage/buckets/fundamentals)

### 2. Aplicar o esquema antes do primeiro deploy

Na raiz deste repositório, instale as dependências com Node.js 22.12 ou superior.

```bash
npm ci
cp .env.example .env.local
```

Preencha `RONCA_MIGRATION_URL` em `.env.local` com a URI do **Session pooler** e execute:

```bash
npm run db:migrate
```

O comando cria o schema privado `ronca` e aplica as migrations versionadas. Ele pode ser executado novamente para aplicar pendências. Também é possível gerar o SQL com `npm run --silent db:sql > ronca-schema.sql` e executar seu conteúdo no **SQL Editor** do Supabase. Use um dos dois métodos.

A migration V14 converte para caixa alta os nomes e marcas de peças, ferramentas e produtos já cadastrados.

Se já houver dados em outro PostgreSQL, importe uma cópia das tabelas para o Supabase antes de iniciar a aplicação. O padrão é o schema `ronca`. Se o banco existente foi restaurado no schema `public`, configure `RONCA_DB_SCHEMA=public` para a migração e para a Vercel. As migrations identificam a tabela de histórico do Flyway e reaproveitam as versões já aplicadas. Arquivos existentes precisam ser copiados do diretório de uploads para o bucket privado, usando o caminho `owner_id/chave` indicado na tabela `anexos`.

### 3. Configurar o projeto na Vercel

Importe o repositório ou reutilize o projeto existente. Em **Settings → Build and Deployment**, selecione a raiz do repositório, onde está [vercel.json](vercel.json). Use **Vite** como preset e **Node.js 22.x**. A configuração do repositório instala com `npm ci`, executa `npm run build`, publica `frontend/dist` e encaminha `/api/*` à função Node.js.

Em **Settings → Environment Variables**, cadastre no ambiente **Production**:

| Variável | Valor |
| --- | --- |
| `RONCA_DATABASE_URL` | URI do **Transaction pooler** do Supabase com senha e SSL |
| `RONCA_JWT_SECRET` | Segredo estável com pelo menos 32 bytes. Gere com `openssl rand -hex 32` |
| `SUPABASE_URL` | URL do projeto, como `https://referencia.supabase.co` |
| `SUPABASE_SECRET_KEY` | Chave **Secret** do projeto Supabase. Uma chave legada `service_role` também funciona sob o nome `SUPABASE_SERVICE_ROLE_KEY` |
| `SUPABASE_STORAGE_BUCKET` | Opcional. O padrão é `ronca-anexos` |
| `RONCA_DB_SCHEMA` | Opcional. O padrão é `ronca` |
| `RONCA_REGISTRATION` | Opcional. O padrão permite cadastro. Use `false` após cadastrar as contas desejadas |

A URI de migração é usada no terminal ou no SQL Editor. Para **Preview**, configure um banco e bucket de teste se precisar que os previews sejam interativos. As variáveis da API são lidas no servidor.

Envie o commit para a branch de produção configurada na Vercel e gere um novo deploy. Depois, abra `/api/saude` para confirmar a conexão com o PostgreSQL. A rota deve retornar `{"status":"ok"}`. Crie uma conta e cadastre um veículo e seu projeto. O contrato REST está em `/api/openapi.json` e na [documentação dos endpoints](docs/api.md).

Para ativar os dados fictícios em um ambiente de demonstração, defina `RONCA_DEMO_PASSWORD` no arquivo local e execute `npm run db:demo` após as migrations. Entre com `demo@ronca.local` e a senha escolhida. A variável `RONCA_DEMO=true` na Vercel exibe o atalho de demonstração na tela de login.

## Instalar o Ronca como aplicativo

Abra o site publicado em HTTPS. No Chrome ou Edge, use a opção de instalação do navegador. No iPhone, abra o menu de compartilhamento do Safari, toque em **Adicionar à Tela de Início** e ative **Abrir como App da Web**, quando disponível. [Instalação pelo navegador](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable#installation_from_browser_ui) · [Instalação pelo Safari no iPhone](https://support.apple.com/pt-br/guide/iphone/iphea86e5236/ios)

### Usar sem conexão

Abra o Ronca com conexão e entre na sua conta no aparelho em que pretende usá-lo offline. A versão publicada guarda a interface, as listas principais e os dados e fotos consultados. Em **Produtos**, você pode alternar entre as categorias cadastradas e pesquisar no estoque guardado.

Em **Início** ou **Antes e depois**, você pode iniciar e finalizar trabalhos offline. Os horários e as fotos ficam no aparelho até serem enviados. Quando a conexão voltar, abra o Ronca para sincronizar. Se a sessão tiver expirado, entre na mesma conta para retomar o envio. Alterações de estoque, cadastros e exportação de relatórios precisam de conexão. Limpar os dados do site no navegador remove inclusive os trabalhos que ainda aguardam envio.

## Importar itens de uma nota fiscal

Em **Ferramentas**, **Peças** ou **Produtos e estoque**, selecione **Importar nota fiscal**. Escolha um XML de NF-e/NFC-e, um PDF ou uma imagem JPG, PNG ou WebP. O leitor também aceita comprovantes de pedido em PDF ou imagem com o preço dos itens. O limite é de 15 MB por arquivo e 10 páginas por PDF.

Confira o nome, a marca, a data da compra, a quantidade e o preço unitário. Na nota fiscal, o Ronca usa a data de emissão como data da compra. Escolha a categoria e defina o projeto para cada peça. Se souber o código da peça, você pode informá-lo. Após a confirmação, o Ronca cadastra até 50 itens e registra a entrada no estoque dos produtos. A leitura ocorre no navegador. O servidor recebe os campos confirmados.

Em uma instalação existente, aplique a migration V8 com `npm run db:migrate` antes de publicar a versão que inclui a importação.

## Desenvolvimento local

Preencha em `.env.local` as mesmas variáveis da API, apontando para um ambiente Supabase de desenvolvimento, e use:

```bash
npm run dev
```

O Vite serve a interface em [127.0.0.1:5173](http://127.0.0.1:5173/) e encaminha `/api` à função local em `127.0.0.1:8080`. O backend legado em Java está disponível em [backend](backend) para manutenção do ambiente original e consulta às regras. O deploy Vercel usa [api/index.js](api/index.js), [server](server) e as migrations SQL compartilhadas.

## Fluxos preservados

- Planeje as etapas das peças com prazo, dependências, peso e complexidade. O Kanban aceita arrastar cartões ou alterar o status pelo seletor.
- Registre as horas do diário com intervalo, peças e ferramentas. Use **Consumo da atividade** para baixar materiais. O histórico preserva o preço aplicado e o estorno repõe o saldo.
- Classifique como **Compra para estoque** as despesas destinadas ao estoque e vincule o lançamento à entrada. A despesa e a entrada precisam ter o mesmo valor total.
- O caixa usa a data do pagamento. O custo do projeto soma despesas diretas, materiais efetivamente consumidos e mão de obra própria estimada.
- O cartão **Gastos totais** também soma as aquisições de ferramentas próprias e as entradas de produtos sem despesa vinculada. Entradas vinculadas entram no total pelo pagamento da despesa. As compras sem vínculo com um projeto ficam na visão geral da oficina e respeitam o período selecionado.
- Na galeria, a API autoriza o envio e o navegador transfere o arquivo direto ao bucket privado. Após verificar o arquivo, a API registra os metadados. O download exige autenticação no Ronca e usa uma URL assinada de curta duração.
- Exporte os relatórios em PDF ou CSV na área de relatórios.

## Testes

```bash
npm test
npm run build
```

Para a suíte integrada, disponibilize um PostgreSQL local dedicado. O teste cria e remove um schema temporário, e simula o contrato HTTP do Supabase Storage.

```bash
RONCA_TEST_DATABASE_URL=postgresql://ronca:senha@127.0.0.1:5432/ronca_test npm test
```

Confira também a [modelagem PostgreSQL](docs/modelagem.md) e as [imagens demonstrativas](docs/imagens.md).
