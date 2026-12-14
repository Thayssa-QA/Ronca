package br.com.ronca.entity;

import java.time.LocalDate;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "anexos")
public class Anexo extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @NotNull
    public Long projetoId;

    public Long pecaId;

    public Long etapaId;

    public Long atividadeId;

    public Long despesaId;

    @NotNull
    public LocalDate data;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "GERAL|ANTES|DURANTE|DEPOIS|DANO|DOCUMENTO|NOTA_FISCAL|MANUAL")
    public String fase = "GERAL";

    @NotBlank
    @Size(max = 255)
    public String tipo;

    @NotBlank
    @Size(max = 255)
    @JsonIgnore
    public String chave;

    @NotNull
    public Long tamanho;
}
