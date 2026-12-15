package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "produtos")
public class Produto extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @Size(max = 255)
    public String marca;

    @NotNull
    public Long categoriaId;

    @NotBlank
    @Size(max = 255)
    public String unidade;

    @Positive
    @Digits(integer = 12, fraction = 4)
    public BigDecimal quantidadePorUnidade;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 12, fraction = 4)
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public BigDecimal quantidadeAdquirida = BigDecimal.ZERO;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 12, fraction = 4)
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public BigDecimal quantidadeDisponivel = BigDecimal.ZERO;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public BigDecimal valorUnitario = BigDecimal.ZERO;

    public Long fornecedorId;

    public LocalDate dataCompra;

    public LocalDate validade;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 12, fraction = 4)
    public BigDecimal estoqueMinimo = BigDecimal.ZERO;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String observacoes;
}
