package br.com.ronca.service;

import br.com.ronca.RoncaApplication;
import br.com.ronca.dto.OperacaoDtos;
import br.com.ronca.dto.Recurso;
import br.com.ronca.entity.*;
import br.com.ronca.exception.RegraException;
import br.com.ronca.repository.OficinaRepository;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.time.LocalDate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Estoque {
    private final OficinaRepository repo;
    private final Registros dados;

    Estoque(OficinaRepository repo, Registros dados) {
        this.repo = repo;
        this.dados = dados;
    }

    @Transactional
    public ObjectNode cadastrarProdutoComEstoque(long owner, ObjectNode corpo) {
        ObjectNode valores = corpo.deepCopy();
        String estoque = valores.remove("estoqueInicial").asText();
        if (!estoque.matches("[0-9]+(\\.[0-9]+)?")) throw new RegraException("Estoque inicial inválido.");
        BigDecimal quantidade = new BigDecimal(estoque).stripTrailingZeros();
        if (quantidade.scale() > 4 || quantidade.precision() - quantidade.scale() > 12) {
            throw new RegraException("Estoque inicial inválido.");
        }
        var produto = dados.salvar(Recurso.PRODUTOS, owner, null, valores);
        if (quantidade.signum() == 0) return produto;
        long id = produto.path("id").asLong();
        var registro = repo.obter(Produto.class, owner, id);
        movimentar(owner, new OperacaoDtos.Estoque(id, "ENTRADA", quantidade, BigDecimal.ZERO,
            null, null, registro.dataCompra, null), null, false);
        return dados.resposta(registro);
    }

    @Transactional
    public ObjectNode movimentar(long owner, br.com.ronca.dto.OperacaoDtos.Estoque pedido, String chave) {
        return movimentar(owner, pedido, chave, false);
    }

    @Transactional
    public ObjectNode baixarDaAtividade(long owner, long atividade, OperacaoDtos.BaixaEstoque pedido, String chave) {
        return movimentar(owner, new OperacaoDtos.Estoque(pedido.produtoId(), "CONSUMO", pedido.quantidade(),
            null, null, atividade, null, null), chave, true);
    }

    private ObjectNode movimentar(long owner, OperacaoDtos.Estoque pedido, String chave, boolean baixaDaAtividade) {
        repo.bloquearEscrita(owner);
        String hash = null;
        if (chave != null) {
            if (!chave.matches("[a-zA-Z0-9-]{16,64}")) throw new RegraException("Chave de operação inválida.");
            hash = hashPedido(pedido, baixaDaAtividade);
            var existente = repo.porChave(owner, chave);
            if (existente.isPresent()) {
                if (!hash.equals(existente.get().hashOperacao)) {
                    throw RegraException.conflito("A chave de operação já foi usada com outros dados.");
                }
                return dados.resposta(existente.get());
            }
        }
        Produto p = repo.obter(Produto.class, owner, pedido.produtoId());
        var m = movimento(owner, p.id, pedido.tipo(), pedido.quantidade());
        m.observacoes = pedido.observacoes();
        m.chaveOperacao = chave;
        m.hashOperacao = hash;
        m.data = pedido.data() == null ? LocalDate.now(RoncaApplication.ZONE) : pedido.data();
        if (!"ENTRADA".equals(m.tipo) && pedido.despesaId() != null) {
            throw new RegraException("Vincule uma despesa somente à entrada de estoque.");
        }
        if (!"CONSUMO".equals(m.tipo) && pedido.atividadeId() != null) {
            throw new RegraException("Vincule a atividade pelo tipo Consumo.");
        }
        switch (m.tipo) {
            case "ENTRADA" -> entrada(owner, pedido, p, m);
            case "SAIDA" -> retirar(p, m);
            case "CONSUMO" -> {
                if (pedido.atividadeId() == null) throw new RegraException("Selecione a atividade do diário.");
                Atividade atividade = repo.obter(Atividade.class, owner, pedido.atividadeId());
                if (baixaDaAtividade && repo.produtosUtilizados(owner, atividade.id).stream().noneMatch(uso ->
                    uso.produtoId() == p.id && m.quantidade.compareTo(new BigDecimal(uso.quantidadePendente())) == 0)) {
                    throw RegraException.conflito("A quantidade pendente mudou. Reabra a atividade para conferir.");
                }
                m.data = atividade.data;
                m.atividadeId = atividade.id;
                retirar(p, m);
            }
            default -> throw new RegraException("Tipo de movimento inválido.");
        }
        persistir(m);
        if ("CONSUMO".equals(m.tipo)) {
            var consumo = new Consumo();
            consumo.ownerId = owner;
            consumo.movimentoId = m.id;
            consumo.custo = Regras.dinheiro(m.quantidade, m.valorUnitario);
            repo.incluir(consumo);
        }
        return dados.resposta(m);
    }

    @Transactional
    public ObjectNode estornar(long owner, long id) {
        repo.bloquearEscrita(owner);
        Movimento anterior = repo.obter(Movimento.class, owner, id);
        if (!"CONSUMO".equals(anterior.tipo)) throw new RegraException("Apenas consumos podem ser estornados.");
        var anteriores = repo.porVinculo(Movimento.class, owner, "origemId", id);
        if (!anteriores.isEmpty()) return dados.resposta(anteriores.getFirst());
        Produto p = repo.obter(Produto.class, owner, anterior.produtoId);
        var m = movimento(owner, p.id, "ESTORNO", anterior.quantidade);
        m.origemId = id;
        m.atividadeId = anterior.atividadeId;
        m.data = LocalDate.now(RoncaApplication.ZONE);
        m.valorUnitario = anterior.valorUnitario;
        adicionar(p, m);
        persistir(m);
        return dados.resposta(m);
    }

    private void entrada(long owner, br.com.ronca.dto.OperacaoDtos.Estoque pedido, Produto p, Movimento m) {
        if (pedido.valorUnitario() == null) throw new RegraException("Informe o valor unitário da entrada.");
        m.valorUnitario = pedido.valorUnitario();
        if (pedido.despesaId() != null) {
            var despesa = repo.obter(Despesa.class, owner, pedido.despesaId());
            if ("PREVISTA".equals(despesa.status) || despesa.valorTotal.compareTo(Regras.dinheiro(m.quantidade, m.valorUnitario)) != 0) {
                throw new RegraException("Vincule uma despesa realizada ou pendente com o mesmo valor total.");
            }
            if (repo.temVinculo(Movimento.class, owner, "despesaId", despesa.id)) {
                throw RegraException.conflito("A despesa já está vinculada a uma compra de estoque.");
            }
            despesa.destinacao = "ESTOQUE";
            m.despesaId = despesa.id;
        }
        adicionar(p, m);
        p.quantidadeAdquirida = p.quantidadeAdquirida.add(m.quantidade);
        if (p.dataCompra == null || !m.data.isBefore(p.dataCompra)) {
            p.dataCompra = m.data;
            if (m.despesaId != null) p.fornecedorId = repo.obter(Despesa.class, owner, m.despesaId).fornecedorId;
        }
    }

    private static void adicionar(Produto p, Movimento m) {
        BigDecimal saldo = p.quantidadeDisponivel.add(m.quantidade);
        BigDecimal valor = p.valorUnitario.multiply(p.quantidadeDisponivel).add(m.valorUnitario.multiply(m.quantidade));
        p.valorUnitario = valor.divide(saldo, 2, RoundingMode.HALF_UP);
        p.quantidadeDisponivel = saldo;
    }

    private static void retirar(Produto p, Movimento m) {
        if (p.quantidadeDisponivel.compareTo(m.quantidade) < 0) throw RegraException.conflito("Saldo de estoque insuficiente.");
        m.valorUnitario = p.valorUnitario;
        p.quantidadeDisponivel = p.quantidadeDisponivel.subtract(m.quantidade);
    }

    private static String hashPedido(OperacaoDtos.Estoque pedido, boolean baixaDaAtividade) {
        String valor = pedido.valorUnitario() == null ? "" : pedido.valorUnitario().stripTrailingZeros().toPlainString();
        String conteudo = String.join("|", pedido.tipo(), pedido.produtoId().toString(),
            pedido.quantidade().stripTrailingZeros().toPlainString(), valor, Objects.toString(pedido.despesaId(), ""),
            Objects.toString(pedido.atividadeId(), ""), Objects.toString(pedido.data(), ""), Objects.toString(pedido.observacoes(), ""));
        if (baixaDaAtividade) conteudo += "|baixa-estoque";
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(conteudo.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Movimento movimento(long owner, long produto, String tipo, BigDecimal quantidade) {
        Regras.positivo(quantidade, "A quantidade");
        var m = new Movimento();
        m.ownerId = owner;
        m.produtoId = produto;
        m.tipo = tipo;
        m.quantidade = quantidade;
        return m;
    }

    private void persistir(Movimento m) {
        dados.validar(m);
        repo.incluir(m);
        dados.auditar(m.ownerId, m.tipo, "movimentacoes", m.id);
    }
}
