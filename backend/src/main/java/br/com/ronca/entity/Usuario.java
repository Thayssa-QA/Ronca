package br.com.ronca.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "usuarios")
public class Usuario {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
    @ManyToOne(optional = false)
    @JoinColumn(name = "perfil_id")
    public Perfil perfil;
    public String nome;
    public String email;
    public String senha;
    public Instant criadoEm = Instant.now();
}
