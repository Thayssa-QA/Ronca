package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "manutencoes_ferramentas")
public class Manutencao extends Registro {
    @NotNull
    public Long ferramentaId;

    @NotNull
    public LocalDate data;

    public LocalDate proxima;

    @NotBlank
    @Size(max = 255)
    public String descricao;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal custo = BigDecimal.ZERO;

    public Long despesaId;
}
