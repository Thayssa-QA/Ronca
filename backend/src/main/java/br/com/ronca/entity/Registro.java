package br.com.ronca.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.Instant;

@MappedSuperclass
public abstract class Registro {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
    @JsonIgnore
    public Long ownerId;
    public Instant criadoEm;
    public Instant atualizadoEm;
    @JsonIgnore
    public Instant excluidoEm;
    @Version
    public Long versao;

    @PrePersist
    void criar() {
        criadoEm = atualizadoEm = Instant.now();
    }

    @PreUpdate
    void atualizar() {
        atualizadoEm = Instant.now();
    }
}
