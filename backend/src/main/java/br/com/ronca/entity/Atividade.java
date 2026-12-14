package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "atividades")
public class Atividade extends Registro {
    @NotNull
    public Long projetoId;

    @NotNull
    public Long tipoServicoId;

    @NotNull
    public LocalDate data;

    @NotNull
    public LocalTime inicio;

    @NotNull
    public LocalTime termino;

    @NotNull
    @PositiveOrZero
    public Integer intervaloMinutos = 0;

    @NotNull
    @PositiveOrZero
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public Integer minutosEfetivos = 0;

    @NotBlank
    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String descricao;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String problemas;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String ajustes;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String observacoes;

    @NotBlank
    @Size(max = 255)
    public String responsavel;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public BigDecimal valorHora = BigDecimal.ZERO;

    @NotNull
    public Boolean maoObraPropria = true;
}
