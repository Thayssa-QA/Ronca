package br.com.ronca.entity;

import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "etapas_restauracao")
public class Etapa extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @NotNull
    public Long projetoId;

    @NotNull
    public Long pecaId;

    @NotNull
    public Long tipoServicoId;

    public LocalDate inicio;

    public LocalDate prazo;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "A_FAZER|EM_ANDAMENTO|AGUARDANDO_MATERIAL|NECESSITA_AJUSTES|EM_REVISAO|CONCLUIDO")
    public String status = "A_FAZER";

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "NORMAL|BAIXA|ALTA|URGENTE")
    public String prioridade = "NORMAL";

    @NotNull
    @PositiveOrZero
    public Integer peso = 1;

    @NotNull
    @PositiveOrZero
    public Integer complexidade = 1;

    @NotNull
    @PositiveOrZero
    public Integer minutosEstimados = 0;

    @NotNull
    @PositiveOrZero
    public Integer minutosRealizados = 0;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String descricao;
}
