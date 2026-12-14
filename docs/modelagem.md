# Diagrama entidade-relacionamento

Cada registro de negócio pertence a uma conta por `owner_id`. O diagrama omite os vínculos de propriedade repetidos e os timestamps comuns. A coluna `excluido_em` controla o arquivamento, e `versao` dá suporte a atualizações concorrentes. Chaves estrangeiras compostas reforçam o vínculo à mesma conta entre tabelas de negócio. Na hospedagem Vercel, as tabelas ficam no schema privado `ronca` do Supabase por padrão, e cada anexo guarda a chave de um objeto do bucket privado. [Migrations Flyway](../backend/src/main/resources/db/migration)

## Projetos e trabalho

```mermaid
erDiagram
    PERFIS ||--o{ USUARIOS : classifica
    USUARIOS ||--o{ VEICULOS : cadastra
    VEICULOS ||--o{ PROJETOS : recebe
    PROJETOS ||--o{ PECAS : inclui
    CATEGORIAS_PECAS ||--o{ PECAS : classifica
    PROJETOS ||--o{ ETAPAS_RESTAURACAO : planeja
    PECAS ||--o{ ETAPAS_RESTAURACAO : recebe
    TIPOS_SERVICOS ||--o{ ETAPAS_RESTAURACAO : define
    ETAPAS_RESTAURACAO ||--o{ DEPENDENCIAS_ETAPAS : exige
    ETAPAS_RESTAURACAO ||--o{ DEPENDENCIAS_ETAPAS : requisito
    PROJETOS ||--o{ ATIVIDADES : registra
    TIPOS_SERVICOS ||--o{ ATIVIDADES : classifica
    ATIVIDADES ||--o{ ATIVIDADES_PECAS : detalha
    PECAS ||--o{ ATIVIDADES_PECAS : vincula
    PROJETOS ||--o{ PENDENCIAS : acompanha
    ETAPAS_RESTAURACAO o|--o{ PENDENCIAS : origina
    ETAPAS_RESTAURACAO o|--o{ CHECKLISTS : verifica
    PENDENCIAS o|--o{ CHECKLISTS : verifica
    PROJETOS o|--o{ HISTORICO_STATUS : preserva
    USUARIOS ||--o{ HISTORICO_STATUS : registra
    USUARIOS ||--o{ AUDITORIA : opera
```

## Materiais, ferramentas, despesas e arquivos

```mermaid
erDiagram
    CATEGORIAS_PRODUTOS ||--o{ PRODUTOS : classifica
    FORNECEDORES o|--o{ PRODUTOS : fornece
    PRODUTOS ||--o{ MOVIMENTACOES_ESTOQUE : movimenta
    MOVIMENTACOES_ESTOQUE o|--o| MOVIMENTACOES_ESTOQUE : estorna
    ATIVIDADES o|--o{ MOVIMENTACOES_ESTOQUE : consome
    MOVIMENTACOES_ESTOQUE ||--o| CONSUMO_PRODUTOS : contabiliza
    CATEGORIAS_FERRAMENTAS ||--o{ FERRAMENTAS : classifica
    FERRAMENTAS ||--o{ ATIVIDADES_FERRAMENTAS : registra
    ATIVIDADES ||--o{ ATIVIDADES_FERRAMENTAS : utiliza
    FERRAMENTAS ||--o{ MANUTENCOES_FERRAMENTAS : recebe
    DESPESAS o|--o| MANUTENCOES_FERRAMENTAS : contabiliza
    DESPESAS o|--o| MOVIMENTACOES_ESTOQUE : financia
    CATEGORIAS_DESPESAS ||--o{ DESPESAS : classifica
    PROJETOS ||--o{ DESPESAS : contabiliza
    PECAS o|--o{ DESPESAS : detalha
    FORNECEDORES o|--o{ DESPESAS : recebe
    DESPESAS ||--o{ PAGAMENTOS : quita
    PROJETOS ||--o{ ANEXOS : reúne
    PECAS o|--o{ ANEXOS : documenta
    ETAPAS_RESTAURACAO o|--o{ ANEXOS : documenta
    ATIVIDADES o|--o{ ANEXOS : documenta
    DESPESAS o|--o{ ANEXOS : comprova
```

Um checklist pertence a exatamente uma etapa ou uma pendência. Cada despesa possui, no máximo, um pagamento ativo. Os registros arquivados mantêm o histórico de baixas e reaberturas. Um consumo tem um único movimento original e pode ter um movimento de estorno. Uma despesa de compra pode se vincular a uma entrada de estoque.

As quantidades usam `NUMERIC(16,4)`, os valores monetários usam `NUMERIC(16,2)`, o diário usa `DATE` com `TIME` para os horários informados, e os eventos técnicos usam `TIMESTAMPTZ`. As tabelas de vínculo representam o uso de várias peças e ferramentas numa atividade e as dependências entre etapas. A aplicação impede ciclos nas dependências.
