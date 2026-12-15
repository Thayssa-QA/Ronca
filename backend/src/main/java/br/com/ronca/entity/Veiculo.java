package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "veiculos")
public class Veiculo extends Registro {
    @NotBlank
    @Size(max = 255)
    public String marca;

    @NotBlank
    @Size(max = 255)
    public String modelo;

    @NotNull
    @Pattern(regexp = "[0-9]{4}")
    @DecimalMin("1886")
    @DecimalMax("2200")
    @Column(length = 4)
    public String ano;

    @Size(max = 255)
    public String placa;

    @NotNull
    @PositiveOrZero
    public Integer quilometragem = 0;

    @Size(max = 255)
    public String corOriginal;

    @Size(max = 255)
    public String corPretendida;

    public LocalDate dataAquisicao;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal valorAquisicao = BigDecimal.ZERO;
}
