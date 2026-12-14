package br.com.ronca.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "checklists")
public class Checklist extends Registro {
    public Long etapaId;

    public Long pendenciaId;

    @NotBlank
    @Size(max = 255)
    public String descricao;

    @NotNull
    public Boolean concluido = false;
}
