package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "ferramentas")
public class Ferramenta extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @Size(max = 255)
    public String marca;

    @Size(max = 255)
    public String modelo;

    @NotNull
    public Long categoriaId;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal valorAquisicao = BigDecimal.ZERO;

    public LocalDate dataAquisicao;

    @Size(max = 255)
    public String conservacao;

    @NotNull
    @PositiveOrZero
    public Integer quantidade = 1;

    @Size(max = 255)
    public String localizacao;

    @Size(max = 255)
    public String frequencia;

    public LocalDate ultimaManutencao;

    public LocalDate proximaManutencao;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String observacoes;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "PROPRIA|ALUGADA|EMPRESTADA")
    public String propriedade = "PROPRIA";
}
