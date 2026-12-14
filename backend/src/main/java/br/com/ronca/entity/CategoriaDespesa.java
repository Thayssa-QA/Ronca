package br.com.ronca.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "categorias_despesas")
public class CategoriaDespesa extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String descricao;

    @NotBlank
    @Pattern(regexp = "PECAS|MATERIAIS|FERRAMENTAS|MAO_DE_OBRA|OUTRAS")
    public String natureza = "OUTRAS";
}
