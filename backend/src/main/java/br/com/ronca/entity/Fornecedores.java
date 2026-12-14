package br.com.ronca.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "fornecedores")
public class Fornecedores extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @Size(max = 255)
    public String contato;

    @Size(max = 255)
    public String telefone;

    @Size(max = 255)
    public String email;

    @Size(max = 255)
    public String documento;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String endereco;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String observacoes;
}
