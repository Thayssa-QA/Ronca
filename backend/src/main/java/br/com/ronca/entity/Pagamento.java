package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "pagamentos")
public class Pagamento extends Registro {
    @NotNull
    public Long despesaId;

    @NotNull
    public LocalDate data;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal valor = BigDecimal.ZERO;

    @Size(max = 255)
    public String forma;
}
