package br.com.ronca.entity;

import java.math.BigDecimal;
import com.fasterxml.jackson.annotation.JsonIgnore;
import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "movimentacoes_estoque")
public class Movimento extends Registro {
    @NotNull
    public Long produtoId;

    public Long despesaId;

    public Long atividadeId;

    @NotNull
    public LocalDate data;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "ENTRADA|SAIDA|CONSUMO|ESTORNO")
    public String tipo = "ENTRADA";

    @NotNull
    @PositiveOrZero
    @Digits(integer = 12, fraction = 4)
    public BigDecimal quantidade;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal valorUnitario = BigDecimal.ZERO;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String observacoes;

    public Long origemId;

    @JsonIgnore
    public String chaveOperacao;

    @JsonIgnore
    public String hashOperacao;
}
