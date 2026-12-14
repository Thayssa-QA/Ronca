package br.com.ronca.entity;

import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "pendencias")
public class Pendencia extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @NotNull
    public Long projetoId;

    public Long etapaId;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String descricao;

    public LocalDate inicio;

    public LocalDate prazo;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "NORMAL|BAIXA|ALTA|URGENTE")
    public String prioridade = "NORMAL";

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "A_FAZER|EM_ANDAMENTO|AGUARDANDO_MATERIAL|NECESSITA_AJUSTES|EM_REVISAO|CONCLUIDO")
    public String status = "A_FAZER";
}
