package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "projetos")
public class Projeto extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @NotNull
    public Long veiculoId;

    public LocalDate inicio;

    public LocalDate previsao;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal orcamento = BigDecimal.ZERO;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal valorHora = BigDecimal.ZERO;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String descricao;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "NAO_INICIADA|EM_ANDAMENTO|PAUSADA|CONCLUIDA|CANCELADA")
    public String status = "NAO_INICIADA";
}
