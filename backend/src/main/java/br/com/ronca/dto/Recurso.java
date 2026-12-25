package br.com.ronca.dto;

import br.com.ronca.entity.*;
import br.com.ronca.exception.RegraException;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

public enum Recurso {
    VEICULOS("veiculos", Veiculo.class, "marca modelo placa", "dataAquisicao"),
    PROJETOS("projetos", Projeto.class, "nome descricao", "inicio", "veiculoId", VEICULOS),
    CAT_PECAS("categorias-pecas", CategoriaPeca.class, "nome descricao", ""),
    TIPOS("tipos-servicos", TipoServico.class, "nome descricao", ""),
    PECAS("pecas", Peca.class, "nome codigo marca problemas", "previsao", "projetoId", PROJETOS, "categoriaId", CAT_PECAS),
    ETAPAS("etapas", Etapa.class, "nome descricao", "prazo", "projetoId", PROJETOS, "pecaId", PECAS, "tipoServicoId", TIPOS),
    ATIVIDADES("atividades", Atividade.class, "descricao responsavel observacoes", "data", "projetoId", PROJETOS, "tipoServicoId", TIPOS),
    FORNECEDORES("fornecedores", Fornecedores.class, "nome contato documento", ""),
    CAT_PRODUTOS("categorias-produtos", CategoriaProduto.class, "nome descricao", ""),
    PRODUTOS("produtos", Produto.class, "nome marca unidade", "dataCompra", "categoriaId", CAT_PRODUTOS, "fornecedorId", FORNECEDORES),
    CAT_FERRAMENTAS("categorias-ferramentas", CategoriaFerramenta.class, "nome descricao", ""),
    FERRAMENTAS("ferramentas", Ferramenta.class, "nome marca modelo", "dataAquisicao", "categoriaId", CAT_FERRAMENTAS),
    CAT_DESPESAS("categorias-despesas", CategoriaDespesa.class, "nome descricao", ""),
    DESPESAS("despesas", Despesa.class, "descricao formaPagamento", "data", "projetoId", PROJETOS,
        "pecaId", PECAS, "categoriaId", CAT_DESPESAS, "fornecedorId", FORNECEDORES),
    PAGAMENTOS("pagamentos", Pagamento.class, "forma", "data", "despesaId", DESPESAS),
    MANUTENCOES("manutencoes", Manutencao.class, "descricao", "data", "ferramentaId", FERRAMENTAS, "despesaId", DESPESAS),
    PENDENCIAS("pendencias", Pendencia.class, "nome descricao", "prazo", "projetoId", PROJETOS, "etapaId", ETAPAS),
    CHECKLISTS("checklists", Checklist.class, "descricao", "", "etapaId", ETAPAS, "pendenciaId", PENDENCIAS),
    MOVIMENTOS("movimentacoes", Movimento.class, "observacoes", "data", "produtoId", PRODUTOS, "despesaId", DESPESAS, "atividadeId", ATIVIDADES),
    CONSUMOS("consumos", Consumo.class, "", "", "movimentoId", MOVIMENTOS),
    ANEXOS("anexos", Anexo.class, "nome", "data", "projetoId", PROJETOS, "pecaId", PECAS,
        "etapaId", ETAPAS, "atividadeId", ATIVIDADES, "despesaId", DESPESAS),
    STATUS("historico-status", HistoricoStatus.class, "recurso atual", "", "projetoId", PROJETOS),
    AUDITORIA("auditoria", Auditoria.class, "acao recurso", "");

    public final String rota;
    public final Class<? extends Registro> tipo;
    public final List<String> busca;
    public final String data;
    public final Map<String, Recurso> vinculos;

    Recurso(String rota, Class<? extends Registro> tipo, String busca, String data, Object... vinculos) {
        this.rota = rota;
        this.tipo = tipo;
        this.busca = busca.isEmpty() ? List.of() : List.of(busca.split(" "));
        this.data = data;
        var mapa = new java.util.LinkedHashMap<String, Recurso>();
        for (int i = 0; i < vinculos.length; i += 2) mapa.put((String) vinculos[i], (Recurso) vinculos[i + 1]);
        this.vinculos = java.util.Collections.unmodifiableMap(mapa);
    }

    public static Recurso daRota(String rota) {
        return Arrays.stream(values()).filter(r -> r.rota.equals(rota)).findFirst().orElseThrow(RegraException::ausente);
    }

    public boolean administradoPeloSistema() {
        return switch (this) {
            case PAGAMENTOS, MOVIMENTOS, CONSUMOS, ANEXOS, STATUS, AUDITORIA -> true;
            default -> false;
        };
    }
}
