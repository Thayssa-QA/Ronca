package br.com.ronca.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "perfis")
public class Perfil {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
    public String nome;
}
