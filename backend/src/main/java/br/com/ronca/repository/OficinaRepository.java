package br.com.ronca.repository;

import br.com.ronca.dto.Recurso;
import br.com.ronca.entity.Registro;
import br.com.ronca.entity.Movimento;
import br.com.ronca.entity.Projeto;
import br.com.ronca.exception.RegraException;
import jakarta.persistence.*;
import jakarta.persistence.criteria.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class OficinaRepository {
    private final EntityManager em;
    private final JdbcTemplate jdbc;

    public OficinaRepository(EntityManager em, JdbcTemplate jdbc) {
        this.em = em;
        this.jdbc = jdbc;
    }

    public enum Relacao {
        PECAS("atividades_pecas", "atividade_id", "peca_id", "atividades"),
        FERRAMENTAS("atividades_ferramentas", "atividade_id", "ferramenta_id", "atividades"),
        DEPENDENCIAS("dependencias_etapas", "etapa_id", "requisito_id", "etapas_restauracao");

        final String tabela, origem, destino, pai;
        Relacao(String tabela, String origem, String destino, String pai) {
            this.tabela = tabela;
            this.origem = origem;
            this.destino = destino;
            this.pai = pai;
        }
    }

    public <T extends Registro> T obter(Class<T> tipo, long owner, long id) {
        T registro = em.find(tipo, id);
        if (registro == null || !Objects.equals(registro.ownerId, owner) || registro.excluidoEm != null) {
            throw RegraException.ausente();
        }
        return registro;
    }

    public void incluir(Registro registro) { em.persist(registro); }
    public void flush() { em.flush(); }

    public Optional<Movimento> porChave(long owner, String chave) {
        return em.createQuery("from Movimento m where m.ownerId = :owner and m.chaveOperacao = :chave", Movimento.class)
            .setParameter("owner", owner).setParameter("chave", chave).getResultList().stream().findFirst();
    }

    public void bloquearEscrita(long owner) {
        jdbc.queryForObject("select id from usuarios where id = ? for update", Long.class, owner);
    }

    public <T extends Registro> List<T> todos(Class<T> tipo, long owner) {
        var cb = em.getCriteriaBuilder();
        var query = cb.createQuery(tipo);
        var root = query.from(tipo);
        query.where(cb.equal(root.get("ownerId"), owner), cb.isNull(root.get("excluidoEm")));
        return em.createQuery(query.orderBy(cb.desc(root.get("id")))).getResultList();
    }

    public <T extends Registro> List<T> porVinculo(Class<T> tipo, long owner, String campo, long id) {
        var cb = em.getCriteriaBuilder();
        var query = cb.createQuery(tipo);
        var root = query.from(tipo);
        query.where(cb.equal(root.get("ownerId"), owner), cb.isNull(root.get("excluidoEm")), cb.equal(root.get(campo), id));
        return em.createQuery(query.orderBy(cb.desc(root.get("id")))).getResultList();
    }

    public boolean temVinculo(Class<? extends Registro> tipo, long owner, String campo, long id) {
        var cb = em.getCriteriaBuilder();
        var query = cb.createQuery(Long.class);
        var root = query.from(tipo);
        query.select(root.get("id")).where(cb.equal(root.get("ownerId"), owner),
            cb.isNull(root.get("excluidoEm")), cb.equal(root.get(campo), id));
        return !em.createQuery(query).setMaxResults(1).getResultList().isEmpty();
    }

    public record Pagina(List<? extends Registro> conteudo, long total) {}

    public Pagina pagina(Recurso recurso, long owner, Map<String, String> filtros, int pagina, int tamanho) {
        var cb = em.getCriteriaBuilder();
        var query = cb.createQuery(recurso.tipo);
        var root = query.from(recurso.tipo);
        var count = cb.createQuery(Long.class);
        var countRoot = count.from(recurso.tipo);
        List<Long> ids = filtroAssociacao(recurso, filtros);
        query.where(filtros(recurso, owner, filtros, ids, cb, query, root));
        count.select(cb.count(countRoot)).where(filtros(recurso, owner, filtros, ids, cb, count, countRoot));
        var ordem = recurso.data.isBlank() ? List.of(cb.desc(root.get("id"))) :
            List.of(cb.desc(cb.coalesce(root.<LocalDate>get(recurso.data), LocalDate.of(1800, 1, 1))), cb.desc(root.get("id")));
        return new Pagina(em.createQuery(query.orderBy(ordem)).setFirstResult(pagina * tamanho)
            .setMaxResults(tamanho).getResultList(), em.createQuery(count).getSingleResult());
    }

    private List<Long> filtroAssociacao(Recurso recurso, Map<String, String> filtros) {
        if (recurso != Recurso.ATIVIDADES) return null;
        List<Long> ids = null;
        if (filtros.containsKey("pecaId")) ids = inversa(Relacao.PECAS, id(filtros.get("pecaId")));
        if (filtros.containsKey("ferramentaId")) {
            var ferramentas = inversa(Relacao.FERRAMENTAS, id(filtros.get("ferramentaId")));
            if (ids == null) return ferramentas;
            ids = ids.stream().filter(new HashSet<>(ferramentas)::contains).toList();
        }
        return ids;
    }

    private Predicate[] filtros(Recurso r, long owner, Map<String, String> f, List<Long> ids, CriteriaBuilder cb, CriteriaQuery<?> query, Root<?> root) {
        var p = new ArrayList<Predicate>();
        p.add(cb.equal(root.get("ownerId"), owner));
        p.add(cb.isNull(root.get("excluidoEm")));
        if (ids != null) p.add(ids.isEmpty() ? cb.disjunction() : root.get("id").in(ids));
        String busca = f.getOrDefault("q", "").strip().toLowerCase(Locale.ROOT);
        if (!busca.isEmpty() && !r.busca.isEmpty()) {
            String termo = "%" + busca.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
            String termoMaiusculo = termo.toUpperCase(Locale.ROOT);
            boolean inventario = r == Recurso.PECAS || r == Recurso.FERRAMENTAS || r == Recurso.PRODUTOS;
            p.add(cb.or(r.busca.stream().map(c ->
                inventario && ("nome".equals(c) || "marca".equals(c))
                    ? cb.like(cb.upper(root.get(c)), termoMaiusculo, '!')
                    : cb.like(cb.lower(root.get(c)), termo, '!')
            ).toArray(Predicate[]::new)));
        }
        for (var campo : r.vinculos.keySet()) {
            if (f.containsKey(campo)) p.add(cb.equal(root.get(campo), id(f.get(campo))));
        }
        for (String campo : List.of("status", "prioridade", "fase", "tipo", "propriedade", "destinacao")) {
            if (f.containsKey(campo) && temCampo(r, campo)) p.add(cb.equal(root.get(campo), f.get(campo)));
        }
        if (!r.data.isBlank()) {
            if (f.containsKey("de")) p.add(cb.greaterThanOrEqualTo(root.get(r.data), data(f.get("de"))));
            if (f.containsKey("ate")) p.add(cb.lessThanOrEqualTo(root.get(r.data), data(f.get("ate"))));
        }
        if (r == Recurso.ANEXOS && f.containsKey("veiculoId")) {
            var subquery = query.subquery(Long.class);
            var projeto = subquery.from(Projeto.class);
            subquery.select(projeto.get("id")).where(cb.equal(projeto.get("ownerId"), owner),
                cb.equal(projeto.get("veiculoId"), id(f.get("veiculoId"))), cb.isNull(projeto.get("excluidoEm")));
            p.add(root.get("projetoId").in(subquery));
        }
        if (r == Recurso.PRODUTOS && "true".equals(f.get("baixo"))) {
            p.add(cb.le(root.get("quantidadeDisponivel"), root.get("estoqueMinimo")));
        }
        return p.toArray(Predicate[]::new);
    }

    private boolean temCampo(Recurso r, String campo) {
        return em.getMetamodel().entity(r.tipo).getAttributes().stream().anyMatch(a -> a.getName().equals(campo));
    }

    private static long id(String s) {
        try { return Long.parseLong(s); }
        catch (NumberFormatException e) { throw new RegraException("Identificador inválido."); }
    }

    private static LocalDate data(String s) {
        try { return LocalDate.parse(s); }
        catch (DateTimeParseException e) { throw new RegraException("Use a data no formato AAAA-MM-DD."); }
    }

    public List<Long> destinos(Relacao r, long id) {
        return jdbc.queryForList("select " + r.destino + " from " + r.tabela + " where " + r.origem + " = ? order by " + r.destino,
            Long.class, id);
    }

    public List<Long> inversa(Relacao r, long id) {
        return jdbc.queryForList("select rel." + r.origem + " from " + r.tabela + " rel join " + r.pai
            + " pai on pai.id = rel." + r.origem + " where rel." + r.destino + " = ? and pai.excluido_em is null",
            Long.class, id);
    }

    public Map<Long, List<Long>> associacoes(Relacao r, long owner) {
        var resultado = new HashMap<Long, List<Long>>();
        jdbc.query("select r." + r.origem + ", r." + r.destino + " from " + r.tabela + " r join " + r.pai
                + " p on p.id = r." + r.origem + " where p.owner_id = ? and p.excluido_em is null order by 1, 2",
            rs -> { resultado.computeIfAbsent(rs.getLong(1), k -> new ArrayList<>()).add(rs.getLong(2)); }, owner);
        return resultado;
    }

    public void substituir(Relacao r, long id, List<Long> destinos) {
        jdbc.update("delete from " + r.tabela + " where " + r.origem + " = ?", id);
        jdbc.batchUpdate("insert into " + r.tabela + " (" + r.origem + ", " + r.destino + ") values (?, ?)",
            destinos.stream().map(destino -> new Object[] {id, destino}).toList());
    }

    public record ProdutoUtilizado(long produtoId, BigDecimal quantidade) {}

    public record SaldoProdutoUtilizado(long produtoId, BigDecimal quantidade, BigDecimal quantidadeBaixada,
                                        String quantidadePendente) {}

    public List<SaldoProdutoUtilizado> produtosUtilizados(long owner, long atividade) {
        return jdbc.query("""
            select produto_id, quantidade, quantidade_baixada, quantidade_pendente
            from atividades_produtos_saldos where owner_id = ? and atividade_id = ? order by produto_id
            """, (rs, linha) -> new SaldoProdutoUtilizado(rs.getLong(1), rs.getBigDecimal(2), rs.getBigDecimal(3),
                rs.getBigDecimal(4).toPlainString()), owner, atividade);
    }

    public void substituirProdutosUtilizados(long owner, long atividade, List<ProdutoUtilizado> produtos) {
        jdbc.update("delete from atividades_produtos where owner_id = ? and atividade_id = ?", owner, atividade);
        jdbc.batchUpdate("insert into atividades_produtos (owner_id, atividade_id, produto_id, quantidade) values (?, ?, ?, ?)",
            produtos.stream().map(p -> new Object[] {owner, atividade, p.produtoId(), p.quantidade()}).toList());
    }

    public boolean produtoVinculadoAAtividade(long owner, long produto) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists (
                select 1 from atividades_produtos uso join atividades a on a.id = uso.atividade_id
                where uso.owner_id = ? and uso.produto_id = ? and a.excluido_em is null
            )
            """, Boolean.class, owner, produto));
    }

    public boolean trabalhoEmAndamento(long owner, long peca) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists (select 1 from trabalhos where owner_id = ? and peca_id = ? and finalizado_em is null)
            """, Boolean.class, owner, peca));
    }
}
