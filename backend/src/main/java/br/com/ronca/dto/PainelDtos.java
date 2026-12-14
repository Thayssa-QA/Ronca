package br.com.ronca.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;

public final class PainelDtos {
    private PainelDtos() {}

    public record Filtro(Long projetoId, Long veiculoId, Long categoriaId, Long categoriaDespesaId, Long pecaId,
                         Long tipoServicoId, @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate de,
                         @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate ate) {
        public boolean inclui(LocalDate data) {
            if (data == null) return de == null && ate == null;
            return (de == null || !data.isBefore(de)) && (ate == null || !data.isAfter(ate));
        }
    }

    public record Resumo(BigDecimal orcamento, BigDecimal desembolso, BigDecimal saldo, BigDecimal orcamentoUsado,
                         BigDecimal previsto, BigDecimal pendente, BigDecimal custoProjeto, BigDecimal materiais,
                         BigDecimal gastosMateriais, BigDecimal ferramentas, BigDecimal maoObra, BigDecimal maoObraEstimada,
                         BigDecimal custoHora, BigDecimal projecao, long minutos, long diasTrabalhados,
                         BigDecimal mediaMinutosDia, long finalizadas, long pendentes, long ajustes, long atrasadas,
                         BigDecimal progresso, long diasDecorridos, LocalDate previsao) {}

    public record Valor(String nome, BigDecimal valor) {}
    public record Gasto(String mes, BigDecimal desembolso, BigDecimal consumido) {}
    public record Intensidade(LocalDate data, long minutos, long atividades, long planejadas) {}
    public record Gantt(long id, String tipo, String nome, String projeto, String status, String prioridade,
                        LocalDate inicio, LocalDate fim, List<Long> dependencias) {}
    public record Andamento(long id, String nome, String veiculo, String status, LocalDate previsao,
                            BigDecimal progresso, long finalizadas, long totalPecas, Long fotoId) {}
    public record Recente(long id, String descricao, LocalDate data, String responsavel, int minutos, String projeto, String tipo) {}

    public record Painel(Resumo resumo, List<Gasto> gastos, List<Valor> gastosCategoria, List<Valor> gastosPeca,
                         List<Valor> horasSemana, List<Valor> horasMes, List<Valor> horasCategoria, List<Valor> horasPeca,
                         List<Valor> atividadesLongas, List<Valor> pecasStatus, List<Valor> evolucao,
                         List<Intensidade> calendario, List<Gantt> cronograma, List<Andamento> projetos,
                         List<Recente> recentes, long ativos, long estoqueBaixo) {}
}
