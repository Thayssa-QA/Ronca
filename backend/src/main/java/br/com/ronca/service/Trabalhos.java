package br.com.ronca.service;

import br.com.ronca.entity.Anexo;
import br.com.ronca.entity.Peca;
import br.com.ronca.exception.RegraException;
import br.com.ronca.repository.OficinaRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Trabalhos {
    private final OficinaRepository repo;
    private final JdbcTemplate jdbc;

    Trabalhos(OficinaRepository repo, JdbcTemplate jdbc) {
        this.repo = repo;
        this.jdbc = jdbc;
    }

    public record Registro(long id, long pecaId, long projetoId, String pecaNome, OffsetDateTime iniciadoEm,
                           OffsetDateTime finalizadoEm, Long antesId, Long depoisId, String descricao) {}

    public record Pagina(List<Registro> itens, int pagina, int tamanho, long total) {}

    @Transactional(readOnly = true)
    public Pagina listar(long owner, Long peca, Boolean emAndamento, int pagina, int tamanho) {
        if (pagina < 0 || tamanho < 1 || tamanho > 100 || pagina > Integer.MAX_VALUE / tamanho) {
            throw new RegraException("Paginação inválida.");
        }
        String condicao = """
            from trabalhos_com_fotos where owner_id = :owner and (:peca is null or peca_id = :peca)
              and (:andamento is null or (finalizado_em is null) = :andamento)
            """;
        var parametros = new MapSqlParameterSource().addValue("owner", owner).addValue("peca", peca, Types.BIGINT)
            .addValue("andamento", emAndamento, Types.BOOLEAN).addValue("limite", tamanho).addValue("offset", pagina * tamanho);
        var consultas = new NamedParameterJdbcTemplate(jdbc);
        var registros = consultas.query("select * " + condicao + " order by id desc limit :limite offset :offset",
            parametros, Trabalhos::registro);
        long total = consultas.queryForObject("select count(*) " + condicao, parametros, Long.class);
        return new Pagina(registros, pagina, tamanho, total);
    }

    @Transactional
    public Registro iniciar(long owner, long peca, Long antes, String descricao, UUID chave) {
        repo.bloquearEscrita(owner);
        String texto = descricao == null || descricao.isBlank() ? null : descricao.strip();
        var existente = jdbc.query("select id, peca_id, antes_id, descricao from trabalhos where owner_id = ? and chave = ?",
            (rs, i) -> new Inicio(rs.getLong("id"), rs.getLong("peca_id"), rs.getObject("antes_id", Long.class), rs.getString("descricao")),
            owner, chave);
        if (!existente.isEmpty()) {
            var anterior = existente.getFirst();
            if (anterior.peca() != peca || !Objects.equals(anterior.foto(), antes) || !Objects.equals(anterior.descricao(), texto)) {
                throw RegraException.conflito("O registro de início já foi usado.");
            }
            return apresentar(owner, anterior.id());
        }
        repo.obter(Peca.class, owner, peca);
        if (repo.trabalhoEmAndamento(owner, peca)) throw RegraException.conflito("Já há um trabalho em andamento nesta peça.");
        validarFoto(owner, peca, antes, "ANTES");
        long id = jdbc.queryForObject("""
            insert into trabalhos (owner_id, peca_id, antes_id, descricao, chave) values (?, ?, ?, ?, ?) returning id
            """, Long.class, owner, peca, antes, texto, chave);
        return apresentar(owner, id);
    }

    @Transactional
    public Registro finalizar(long owner, long id, Long depois) {
        repo.bloquearEscrita(owner);
        var linhas = jdbc.query("select peca_id, finalizado_em, depois_id from trabalhos where owner_id = ? and id = ?",
            (rs, i) -> new Fim(rs.getLong("peca_id"), rs.getObject("finalizado_em", OffsetDateTime.class), rs.getObject("depois_id", Long.class)),
            owner, id);
        if (linhas.isEmpty()) throw RegraException.ausente();
        var atual = linhas.getFirst();
        if (atual.horario() != null) {
            if (!Objects.equals(atual.foto(), depois)) throw RegraException.conflito("Este trabalho já foi finalizado.");
        } else {
            validarFoto(owner, atual.peca(), depois, "DEPOIS");
            jdbc.update("update trabalhos set finalizado_em = greatest(iniciado_em, clock_timestamp()), depois_id = ? where id = ?", depois, id);
        }
        return apresentar(owner, id);
    }

    private record Inicio(long id, long peca, Long foto, String descricao) {}
    private record Fim(long peca, OffsetDateTime horario, Long foto) {}

    private void validarFoto(long owner, long peca, Long id, String fase) {
        if (id == null) return;
        var anexo = repo.obter(Anexo.class, owner, id);
        if (!Objects.equals(anexo.pecaId, peca) || !fase.equals(anexo.fase) || !anexo.tipo.startsWith("image/")) {
            throw new RegraException("Selecione uma foto desta peça na fase correspondente.");
        }
    }

    private Registro apresentar(long owner, long id) {
        return jdbc.queryForObject("select * from trabalhos_com_fotos where owner_id = ? and id = ?", Trabalhos::registro, owner, id);
    }

    private static Registro registro(ResultSet rs, int linha) throws SQLException {
        return new Registro(rs.getLong("id"), rs.getLong("peca_id"), rs.getLong("projeto_id"), rs.getString("peca_nome"),
            rs.getObject("iniciado_em", OffsetDateTime.class), rs.getObject("finalizado_em", OffsetDateTime.class),
            rs.getObject("antes_id", Long.class), rs.getObject("depois_id", Long.class), rs.getString("descricao"));
    }
}
