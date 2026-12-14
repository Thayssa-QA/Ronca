CREATE UNIQUE INDEX ux_pagamentos_despesa_ativo ON pagamentos (despesa_id) WHERE excluido_em IS NULL;
CREATE UNIQUE INDEX ux_movimentacoes_compra ON movimentacoes_estoque (despesa_id) WHERE despesa_id IS NOT NULL;
CREATE UNIQUE INDEX ux_manutencoes_despesa_ativo ON manutencoes_ferramentas (despesa_id) WHERE despesa_id IS NOT NULL AND excluido_em IS NULL;
