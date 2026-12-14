package br.com.ronca.service;

import br.com.ronca.dto.OperacaoDtos;
import br.com.ronca.entity.*;
import br.com.ronca.exception.RegraException;
import br.com.ronca.repository.OficinaRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EstoqueTest {
    @Mock OficinaRepository repo;
    @Mock Registros registros;
    @Captor ArgumentCaptor<Registro> escritos;
    Produto produto;

    @BeforeEach
    void produto() {
        produto = new Produto();
        produto.id = 11L;
        produto.quantidadeDisponivel = new BigDecimal("5");
        produto.valorUnitario = new BigDecimal("8");
        when(repo.obter(Produto.class, 1, 11)).thenReturn(produto);
    }

    @Test
    void impedeQtdMaiorQueSaldoSemEscreverMovimento() {
        var service = new Estoque(repo, registros);
        var pedido = new OperacaoDtos.Estoque(11L, "SAIDA", new BigDecimal("7"), null, null, null, null, null);
        assertThatThrownBy(() -> service.movimentar(1, pedido, null)).isInstanceOf(RegraException.class);
        assertThat(produto.quantidadeDisponivel).isEqualByComparingTo("5");
        verify(repo, never()).incluir(any());
    }

    @Test
    void fotografaOCustoDoConsumoNaDataDaAtividade() {
        var service = new Estoque(repo, registros);
        var a = new Atividade();
        a.id = 21L;
        a.data = LocalDate.of(2026, 3, 12);
        when(repo.obter(Atividade.class, 1, 21)).thenReturn(a);
        doAnswer(invocacao -> {
            Registro r = invocacao.getArgument(0);
            r.id = r instanceof Movimento ? 101L : 102L;
            return null;
        }).when(repo).incluir(any());
        var pedido = new OperacaoDtos.Estoque(11L, "CONSUMO", new BigDecimal("1.7500"), null, null, 21L, null, null);
        service.movimentar(1, pedido, null);
        assertThat(produto.quantidadeDisponivel).isEqualByComparingTo("3.25");
        verify(repo, times(2)).incluir(escritos.capture());
        assertThat((Movimento) escritos.getAllValues().getFirst()).extracting(m -> m.data).isEqualTo(a.data);
        assertThat(((Consumo) escritos.getAllValues().getLast()).custo).isEqualByComparingTo("14.00");
    }
}
