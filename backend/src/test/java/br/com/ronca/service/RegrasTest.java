package br.com.ronca.service;

import br.com.ronca.entity.Etapa;
import br.com.ronca.exception.RegraException;
import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class RegrasTest {
    @Test
    void calculaJornadaComIntervaloETravessiaDaMeiaNoite() {
        assertThat(Regras.minutos(LocalTime.of(8, 0), LocalTime.of(12, 30), 30)).isEqualTo(240);
        assertThat(Regras.minutos(LocalTime.of(23, 10), LocalTime.of(1, 5), 15)).isEqualTo(100);
        assertThatThrownBy(() -> Regras.minutos(LocalTime.NOON, LocalTime.of(13, 0), 60))
            .isInstanceOf(RegraException.class);
    }

    @Test
    void arredondaConsumoEMaoDeObraEmCentavos() {
        assertThat(Regras.dinheiro(new BigDecimal("0.3333"), new BigDecimal("10.00"))).isEqualByComparingTo("3.33");
        assertThat(Regras.custoHora(15, new BigDecimal("51.10"))).isEqualByComparingTo("12.78");
    }

    @Test
    void ponderaConclusaoPeloPesoEPelaComplexidade() {
        var simples = new Etapa();
        simples.peso = 2;
        simples.complexidade = 1;
        simples.status = "CONCLUIDO";
        var complexa = new Etapa();
        complexa.peso = 4;
        complexa.complexidade = 3;
        assertThat(PainelService.progresso(List.of(simples, complexa), e -> "CONCLUIDO".equals(e.status)))
            .isEqualByComparingTo("14.3");
        assertThat(PainelService.progresso(List.of(), e -> true)).isEqualByComparingTo("0");
    }
}
