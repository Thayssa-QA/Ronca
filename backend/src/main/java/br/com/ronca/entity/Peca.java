package br.com.ronca.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "pecas")
public class Peca extends Registro {
    @NotBlank
    @Size(max = 255)
    public String nome;

    @NotNull
    public Long projetoId;

    @NotNull
    public Long categoriaId;

    @Size(max = 255)
    public String codigo;

    @Size(max = 255)
    public String marca;

    @Size(max = 255)
    public String localizacao;

    @Size(max = 255)
    public String conservacao;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String problemas;

    @Size(max = 20000)
    @Column(columnDefinition = "text")
    public String servicos;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "NORMAL|BAIXA|ALTA|URGENTE")
    public String prioridade = "NORMAL";

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal custoEstimado = BigDecimal.ZERO;

    @NotNull
    @PositiveOrZero
    @Digits(integer = 14, fraction = 2)
    public BigDecimal custoRealizado = BigDecimal.ZERO;

    public LocalDate previsao;

    public LocalDate conclusao;

    @NotBlank
    @Size(max = 255)
    @Pattern(regexp = "AGUARDANDO_AVALIACAO|AGUARDANDO_COMPRA|PENDENTE_RESTAURACAO|EM_RESTAURACAO|NECESSITA_AJUSTES|AGUARDANDO_INSTALACAO|RESTAURADA|SUBSTITUIDA|FINALIZADA")
    public String status = "AGUARDANDO_AVALIACAO";
}
