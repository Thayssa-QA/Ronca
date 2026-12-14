package br.com.ronca.entity;

import java.math.BigDecimal;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "consumo_produtos")
public class Consumo extends Registro {
    @NotNull
    public Long movimentoId;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal custo = BigDecimal.ZERO;
}
