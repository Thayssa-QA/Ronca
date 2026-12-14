package br.com.ronca.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "auditoria")
public class Auditoria extends Registro {
    @NotBlank
    @Size(max = 255)
    public String acao;

    @NotBlank
    @Size(max = 255)
    public String recurso;

    @NotNull
    public Long registroId;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String detalhes;
}
