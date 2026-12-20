package br.com.ronca.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;

public final class OperacaoDtos {
    private OperacaoDtos() {}

    public record Estoque(@NotNull @Positive Long produtoId, @NotBlank @Pattern(regexp = "ENTRADA|SAIDA|CONSUMO") String tipo,
                          @NotNull @Positive @Digits(integer = 12, fraction = 4) BigDecimal quantidade,
                          @PositiveOrZero @Digits(integer = 14, fraction = 2) BigDecimal valorUnitario,
                          @Positive Long despesaId, @Positive Long atividadeId, LocalDate data,
                          @Size(max = 20000) String observacoes) {}

    public record BaixaEstoque(@NotNull @Positive Long produtoId,
                               @NotNull @Positive @Digits(integer = 12, fraction = 4) BigDecimal quantidade) {}

    public record Upload(@NotNull @Positive Long projetoId, @Positive Long pecaId, @Positive Long etapaId,
                         @Positive Long atividadeId, @Positive Long despesaId, LocalDate data,
                         @Pattern(regexp = "GERAL|ANTES|DURANTE|DEPOIS|DANO|DOCUMENTO|NOTA_FISCAL|MANUAL") String fase,
                         @Size(max = 255) String nome) {}
}
