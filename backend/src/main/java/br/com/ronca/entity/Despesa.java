package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "despesas")
public class Despesa extends Registro {
    @NotBlank
    @Size(max = 255)
    public String descricao;

    @NotNull
    public Long categoriaId;

    @NotNull
    public Long projetoId;

    public Long pecaId;

    public Long fornecedorId;

    @NotNull
    public LocalDate data;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 12, fraction = 4)
    public BigDecimal quantidade = BigDecimal.ONE;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal valorUnitario = BigDecimal.ZERO;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public BigDecimal valorTotal = BigDecimal.ZERO;

    @Size(max = 255)
    public String formaPagamento;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "PREVISTA|PENDENTE|PAGA")
    public String status = "PREVISTA";

    public LocalDate dataPagamento;

    @NotBlank
    @Pattern(regexp = "DIRETA|ESTOQUE")
    public String destinacao = "DIRETA";
}
