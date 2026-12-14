package br.com.ronca.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "historico_status")
public class HistoricoStatus extends Registro {
    @NotBlank
    @Size(max = 255)
    public String recurso;

    @NotNull
    public Long registroId;

    @Size(max = 255)
    public String anterior;

    @NotBlank
    @Size(max = 255)
    public String atual;

    public Long projetoId;
}
