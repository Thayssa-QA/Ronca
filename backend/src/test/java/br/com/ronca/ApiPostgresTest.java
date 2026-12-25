package br.com.ronca;

import com.fasterxml.jackson.databind.*;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"ronca.jwt-secret=segredo-exclusivo-dos-testes-spring-12345678", "ronca.demo=false", "debug=false"})
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "RONCA_TEST_DB_URL", matches = ".+")
class ApiPostgresTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    private final LocalDate hoje = LocalDate.now(RoncaApplication.ZONE);

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry configs) {
        configs.add("spring.datasource.url", () -> System.getenv("RONCA_TEST_DB_URL"));
        configs.add("spring.datasource.username", () -> System.getenv().getOrDefault("RONCA_TEST_DB_USER", "ronca"));
        configs.add("spring.datasource.password", () -> System.getenv().getOrDefault("RONCA_TEST_DB_PASSWORD", ""));
        configs.add("ronca.storage", () -> System.getProperty("java.io.tmpdir") + "/ronca-it-uploads");
    }

    record Oficina(String token, long projeto, long peca, long tipo, long produto, long categoriaDespesa) {}

    @Test
    void integraCaixaConsumoEstornoPagamentoEExportacao() throws Exception {
        Oficina o = oficina();
        long despesa = criar(o.token, "despesas", map("projetoId", o.projeto, "categoriaId", o.categoriaDespesa,
            "descricao", "Compra de primer e materiais", "data", hoje, "status", "PAGA", "dataPagamento", hoje,
            "quantidade", 10, "valorUnitario", 12, "destinacao", "ESTOQUE"));
        long atividade = criar(o.token, "atividades", map("projetoId", o.projeto, "tipoServicoId", o.tipo, "descricao", "=Trabalho de funilaria",
            "data", hoje, "inicio", "08:00", "termino", "10:30", "intervaloMinutos", 30, "responsavel", "Ana",
            "pecaIds", List.of(o.peca), "ferramentaIds", List.of()));
        criar(o.token, "movimentacoes", map("produtoId", o.produto, "tipo", "ENTRADA", "quantidade", 10,
            "valorUnitario", 12, "despesaId", despesa, "data", hoje));
        long consumo = criar(o.token, "movimentacoes", map("produtoId", o.produto, "tipo", "CONSUMO",
            "quantidade", 3, "atividadeId", atividade));

        mvc.perform(get("/api/dashboard").header("Authorization", o.token).param("projetoId", "" + o.projeto)
            .param("de", hoje.toString()).param("ate", hoje.toString()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.resumo.desembolso").value(120))
            .andExpect(jsonPath("$.resumo.materiais").value(36))
            .andExpect(jsonPath("$.resumo.maoObraEstimada").value(120))
            .andExpect(jsonPath("$.resumo.custoProjeto").value(156))
            .andExpect(jsonPath("$.resumo.minutos").value(120));
        mvc.perform(get("/api/atividades").header("Authorization", o.token).param("pecaId", "" + o.peca))
            .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1));

        mvc.perform(post("/api/movimentacoes/{id}/estorno", consumo).header("Authorization", o.token)).andExpect(status().isOk());
        mvc.perform(post("/api/movimentacoes/{id}/estorno", consumo).header("Authorization", o.token)).andExpect(status().isOk());
        mvc.perform(get("/api/produtos/{id}", o.produto).header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.quantidadeDisponivel").value(10));
        alterar(o.token, "despesas", despesa, map("status", "PENDENTE")).andExpect(status().isOk());
        alterar(o.token, "despesas", despesa, map("status", "PAGA")).andExpect(status().isOk());
        mvc.perform(get("/api/pagamentos").header("Authorization", o.token).param("despesaId", "" + despesa))
            .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1));

        byte[] pdf = mvc.perform(get("/api/relatorios/financeiro/exportar").header("Authorization", o.token).param("formato", "pdf"))
            .andExpect(status().isOk()).andExpect(content().contentType(MediaType.APPLICATION_PDF)).andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(pdf, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("%PDF");
        String csv = mvc.perform(get("/api/relatorios/horas/exportar").header("Authorization", o.token))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(csv).contains("'=Trabalho de funilaria", "2h 00min");
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk()).andExpect(jsonPath("$.paths['/api/dashboard']").exists());
    }

    @Test
    void cadastraInventarioERegistraInicioEFimDoTrabalho() throws Exception {
        String token = cadastrar();
        long projeto = criar(token, "projetos/novo-carro", map("marca", "Volkswagen", "modelo", "Fusca", "ano", "1974"));
        long peca = criar(token, "pecas", map("nome", "Capô", "marca", "Ação", "projetoId", projeto, "status", "EM_RESTAURACAO"));
        long produto = criar(token, "produtos", map("nome", "Lixa d'água", "marca", "Três M", "unidade", "Folha", "estoqueInicial", 4));
        mvc.perform(get("/api/produtos/{id}", produto).header("Authorization", token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.nome").value("LIXA D'ÁGUA")).andExpect(jsonPath("$.marca").value("TRÊS M"))
            .andExpect(jsonPath("$.quantidadeDisponivel").value(4));
        mvc.perform(get("/api/pecas").header("Authorization", token).param("q", "ação"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.itens[0].nome").value("CAPÔ"))
            .andExpect(jsonPath("$.itens[0].marca").value("AÇÃO"));

        long trabalho = criar(token, "trabalhos", map("pecaId", peca, "chave", UUID.randomUUID(), "descricao", "Lixar"));
        mvc.perform(get("/api/trabalhos").param("emAndamento", "true").param("pecaId", "" + peca).header("Authorization", token))
            .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1));
        postar(token, "trabalhos/" + trabalho + "/finalizar", map()).andExpect(status().isOk());
        mvc.perform(get("/api/trabalhos").param("emAndamento", "false").header("Authorization", token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.itens[0].finalizadoEm").exists());
    }

    @Test
    void baixaProdutoUtilizadoSomentePorSolicitacao() throws Exception {
        Oficina o = oficina();
        criar(o.token, "movimentacoes", map("produtoId", o.produto, "tipo", "ENTRADA", "quantidade", 2, "valorUnitario", 12));
        var uso = map("produtoId", o.produto, "quantidade", "0.375");
        long atividade = criar(o.token, "atividades", map("projetoId", o.projeto, "tipoServicoId", o.tipo,
            "descricao", "Aplicação de primer", "data", hoje, "inicio", "08:00", "termino", "09:00", "responsavel", "Ana",
            "produtosUtilizados", List.of(uso)));
        mvc.perform(get("/api/produtos/{id}", o.produto).header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.quantidadeDisponivel").value(2));

        String rota = "atividades/" + atividade + "/baixa-estoque";
        long movimento = criar(o.token, rota, uso);
        postar(o.token, rota, uso).andExpect(status().isConflict());
        mvc.perform(get("/api/atividades/{id}", atividade).header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.produtosUtilizados[0].quantidadeBaixada").value(0.375));
        mvc.perform(get("/api/produtos/{id}", o.produto).header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.quantidadeDisponivel").value(1.625));

        mvc.perform(post("/api/movimentacoes/{id}/estorno", movimento).header("Authorization", o.token)).andExpect(status().isOk());
        mvc.perform(get("/api/produtos/{id}", o.produto).header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.quantidadeDisponivel").value(2));
    }

    @Test
    void isolaProjetosEArquivosEntreContas() throws Exception {
        Oficina a = oficina();
        String b = cadastrar();
        var entrada = new MockMultipartFile("dados", "", "application/json",
            json.writeValueAsBytes(map("projetoId", a.projeto, "nome", "Foto da oficina.png", "fase", "ANTES")));
        byte[] png = Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+4F9sAAAAASUVORK5CYII=");
        var foto = new MockMultipartFile("arquivo", "foto.png", "image/png", png);
        long id = ler(mvc.perform(multipart("/api/anexos").file(entrada).file(foto).header("Authorization", a.token))
            .andExpect(status().isCreated())).get("id").asLong();

        mvc.perform(get("/api/anexos/{id}/arquivo", id).header("Authorization", a.token)).andExpect(status().isOk())
            .andExpect(content().bytes(png));
        mvc.perform(get("/api/anexos/{id}/arquivo", id).header("Authorization", b)).andExpect(status().isNotFound());
        mvc.perform(get("/api/projetos/{id}", a.projeto).header("Authorization", b)).andExpect(status().isNotFound());
        mvc.perform(get("/api/projetos/{id}", a.projeto)).andExpect(status().isUnauthorized());
        mvc.perform(multipart("/api/anexos").file(entrada).file(foto).header("Authorization", b)).andExpect(status().isNotFound());
        mvc.perform(delete("/api/anexos/{id}", id).header("Authorization", a.token)).andExpect(status().isNoContent());
        mvc.perform(get("/api/anexos/{id}/arquivo", id).header("Authorization", a.token)).andExpect(status().isNotFound());
    }

    @Test
    void aplicaChecklistsDependenciasControleDeVersaoEProgresso() throws Exception {
        Oficina o = oficina();
        long primeira = etapa(o, "Desmontagem", 2, 2, List.of());
        long segunda = etapa(o, "Preparação", 3, 4, List.of(primeira));
        alterar(o.token, "etapas", primeira, map("dependenciaIds", List.of(segunda))).andExpect(status().isBadRequest());
        alterar(o.token, "etapas", segunda, map("status", "EM_ANDAMENTO")).andExpect(status().isBadRequest());
        long check = criar(o.token, "checklists", map("etapaId", primeira, "descricao", "Limpar"));
        alterar(o.token, "etapas", primeira, map("status", "CONCLUIDO")).andExpect(status().isBadRequest());
        alterar(o.token, "checklists", check, map("concluido", true)).andExpect(status().isOk());
        alterar(o.token, "etapas", primeira, map("status", "CONCLUIDO", "versao", 0)).andExpect(status().isOk());
        alterar(o.token, "etapas", primeira, map("prioridade", "ALTA", "versao", 0)).andExpect(status().isConflict());
        alterar(o.token, "etapas", segunda, map("status", "EM_ANDAMENTO")).andExpect(status().isOk());
        mvc.perform(get("/api/dashboard").header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.resumo.progresso").value(25.0));
    }

    @Test
    void repetirChaveDeMovimentacaoPreservaSaldoMesmoComReenvio() throws Exception {
        Oficina o = oficina();
        String chave = UUID.randomUUID().toString();
        var pedido = map("produtoId", o.produto, "tipo", "ENTRADA", "quantidade", 10, "valorUnitario", 2);
        byte[] body = json.writeValueAsBytes(pedido);
        long original = ler(mvc.perform(post("/api/movimentacoes").header("Authorization", o.token)
            .header("Idempotency-Key", chave).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated())).path("id").asLong();
        mvc.perform(post("/api/movimentacoes").header("Authorization", o.token).header("Idempotency-Key", chave)
            .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value((int) original));
        pedido.put("quantidade", 20);
        mvc.perform(post("/api/movimentacoes").header("Authorization", o.token).header("Idempotency-Key", chave)
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(pedido))).andExpect(status().isConflict());
        mvc.perform(get("/api/produtos/{id}", o.produto).header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.quantidadeDisponivel").value(10));
    }

    @Test
    void saldosPermanecemConsistentesEmSaidasSimultaneas() throws Exception {
        Oficina o = oficina();
        criar(o.token, "movimentacoes", map("produtoId", o.produto, "tipo", "ENTRADA", "quantidade", 10,
            "valorUnitario", 2));
        try (var pool = Executors.newFixedThreadPool(2)) {
            var largada = new CountDownLatch(1);
            Callable<Integer> saida = () -> {
                largada.await();
                return postar(o.token, "movimentacoes", map("produtoId", o.produto, "tipo", "SAIDA", "quantidade", 7))
                    .andReturn().getResponse().getStatus();
            };
            var a = pool.submit(saida);
            var b = pool.submit(saida);
            largada.countDown();
            assertThat(List.of(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS))).containsExactlyInAnyOrder(201, 409);
        }
        mvc.perform(get("/api/produtos/{id}", o.produto).header("Authorization", o.token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.quantidadeDisponivel").value(3));
    }

    private long etapa(Oficina o, String nome, int peso, int complexidade, List<Long> deps) throws Exception {
        return criar(o.token, "etapas", map("nome", nome, "projetoId", o.projeto, "pecaId", o.peca, "tipoServicoId", o.tipo,
            "peso", peso, "complexidade", complexidade, "dependenciaIds", deps));
    }

    private Oficina oficina() throws Exception {
        String token = cadastrar();
        long v = criar(token, "veiculos", map("marca", "Chevrolet", "modelo", "Opala", "ano", 1977));
        long projeto = criar(token, "projetos", map("nome", "Projeto de teste", "veiculoId", v, "orcamento", 600, "valorHora", 60));
        long peca = criar(token, "pecas", map("nome", "Capô", "codigo", "CAP-01", "projetoId", projeto, "categoriaId", primeiro(token, "categorias-pecas")));
        long produto = criar(token, "produtos", map("nome", "Primer", "unidade", "L", "categoriaId", primeiro(token, "categorias-produtos")));
        return new Oficina(token, projeto, peca, primeiro(token, "tipos-servicos"), produto, primeiro(token, "categorias-despesas"));
    }

    private String cadastrar() throws Exception {
        JsonNode resposta = ler(mvc.perform(post("/api/auth/cadastro").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(map("nome", "Ana", "email", UUID.randomUUID() + "@teste.local", "senha", "SenhaDeTeste123"))))
            .andExpect(status().isCreated()));
        return "Bearer " + resposta.get("token").asText();
    }

    private long primeiro(String token, String recurso) throws Exception {
        return ler(mvc.perform(get("/api/" + recurso).header("Authorization", token)).andExpect(status().isOk()))
            .path("itens").get(0).path("id").asLong();
    }

    private long criar(String token, String recurso, Map<String, Object> body) throws Exception {
        return ler(postar(token, recurso, body).andExpect(status().isCreated())).get("id").asLong();
    }

    private ResultActions postar(String token, String recurso, Map<String, Object> body) throws Exception {
        return mvc.perform(post("/api/" + recurso).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsBytes(body)));
    }

    private ResultActions alterar(String token, String recurso, long id, Map<String, Object> body) throws Exception {
        return mvc.perform(patch("/api/" + recurso + "/" + id).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsBytes(body)));
    }

    private JsonNode ler(ResultActions resposta) throws Exception {
        return json.readTree(resposta.andReturn().getResponse().getContentAsByteArray());
    }

    private static Map<String, Object> map(Object... pares) {
        var valores = new LinkedHashMap<String, Object>();
        for (int i = 0; i < pares.length; i += 2) valores.put((String) pares[i], pares[i + 1]);
        return valores;
    }
}
