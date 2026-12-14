package br.com.ronca.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "categorias_pecas")
public class CategoriaPeca extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String descricao;
}
