package br.com.ronca.service;

import br.com.ronca.RoncaApplication;
import br.com.ronca.dto.Recurso;
import br.com.ronca.entity.*;
import br.com.ronca.exception.RegraException;
import br.com.ronca.repository.OficinaRepository;
import br.com.ronca.repository.OficinaRepository.ProdutoUtilizado;
import br.com.ronca.repository.OficinaRepository.Relacao;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import jakarta.validation.Validator;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.slf4j.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class Registros {
    private static final Logger LOG = LoggerFactory.getLogger(Registros.class);
    private static final Set<String> CONTROLE = Set.of("id", "ownerId", "criadoEm", "atualizadoEm", "excluidoEm", "versao");
    private final OficinaRepository repo;
    private final ObjectMapper json;
    private final Validator validator;

    public Registros(OficinaRepository repo, ObjectMapper json, Validator validator) {
        this.repo = repo;
        this.json = json;
        this.validator = validator;
    }

    public record Pagina(List<ObjectNode> itens, int pagina, int tamanho, long total) {}

    public Pagina listar(Recurso r, long owner, Map<String, String> filtros, int pagina, int tamanho) {
        if (pagina < 0 || tamanho < 1 || tamanho > 100 || pagina > Integer.MAX_VALUE / tamanho) {
            throw new RegraException("Paginação inválida. Use até 100 registros por página.");
        }
        OficinaRepository.Pagina registros = repo.pagina(r, owner, filtros, pagina, tamanho);
        return new Pagina(registros.conteudo().stream().map(this::resposta).toList(), pagina, tamanho, registros.total());
    }

    public ObjectNode consultar(Recurso r, long owner, long id) {
        return resposta(repo.obter(r.tipo, owner, id));
    }

    @Transactional
    public ObjectNode cadastrarCarro(long owner, ObjectNode corpo) {
        var veiculo = salvar(Recurso.VEICULOS, owner, null, corpo);
        return salvar(Recurso.PROJETOS, owner, null, json.createObjectNode().put("veiculoId", veiculo.path("id").asLong())
            .put("nome", veiculo.path("marca").asText() + " " + veiculo.path("modelo").asText()));
    }

    @Transactional
    public ObjectNode salvar(Recurso r, long owner, Long id, ObjectNode corpo) {
        if (r.administradoPeloSistema()) throw new RegraException("Use a operação específica deste recurso.");
        repo.bloquearEscrita(owner);
        Registro existente = id == null ? null : repo.obter(r.tipo, owner, id);
        var antes = existente == null ? json.createObjectNode() : resposta(existente);
        if (corpo.has("versao") && !corpo.get("versao").equals(antes.get("versao"))
            && (existente == null || !corpo.get("versao").isIntegralNumber() || corpo.get("versao").asLong() != existente.versao)) {
            throw RegraException.conflito("O registro foi alterado. Atualize a página.");
        }
        ObjectNode dados = corpo.deepCopy();
        CONTROLE.forEach(dados::remove);
        Recurso catalogo = switch (r) {
            case PECAS -> Recurso.CAT_PECAS;
            case PRODUTOS -> Recurso.CAT_PRODUTOS;
            case FERRAMENTAS -> Recurso.CAT_FERRAMENTAS;
            default -> null;
        };
        if (catalogo != null) {
            for (String campo : List.of("nome", "marca")) {
                if (dados.path(campo).isTextual()) dados.put(campo, dados.path(campo).asText().toUpperCase(Locale.ROOT));
            }
        }
        if (existente == null && catalogo != null && !dados.hasNonNull("categoriaId")) {
            long categoria = repo.todos(catalogo.tipo, owner).stream()
                .filter(item -> "Sem categoria".equalsIgnoreCase(resposta(item).path("nome").asText()))
                .map(item -> item.id).findFirst().orElseGet(() ->
                    salvar(catalogo, owner, null, json.createObjectNode().put("nome", "Sem categoria")).path("id").asLong());
            dados.put("categoriaId", categoria);
        }
        List<Long> pecas = links(dados, antes, "pecaIds", r == Recurso.ATIVIDADES);
        List<Long> ferramentas = links(dados, antes, "ferramentaIds", r == Recurso.ATIVIDADES);
        List<Long> deps = links(dados, antes, "dependenciaIds", r == Recurso.ETAPAS);
        List<ProdutoUtilizado> produtos = r == Recurso.ATIVIDADES && dados.has("produtosUtilizados")
            ? lerProdutosUtilizados(owner, dados.remove("produtosUtilizados")) : null;
        Registro registro = converter(r, existente, dados);
        registro.ownerId = owner;
        validar(registro);
        validarVinculos(r, registro);
        if (existente != null) validarVinculosFixos(r, registro, antes);
        aplicarRegras(registro, antes, pecas, ferramentas, deps);
        if (existente == null) repo.incluir(registro);
        else registro.atualizadoEm = Instant.now();
        repo.flush();

        switch (registro) {
            case Atividade a -> {
                repo.substituir(Relacao.PECAS, a.id, pecas);
                repo.substituir(Relacao.FERRAMENTAS, a.id, ferramentas);
                if (produtos != null) repo.substituirProdutosUtilizados(owner, a.id, produtos);
            }
            case Etapa e -> repo.substituir(Relacao.DEPENDENCIAS, e.id, deps);
            case Despesa d -> sincronizarPagamento(d);
            case Manutencao m -> atualizarManutencao(m.ownerId, m.ferramentaId);
            default -> { }
        }
        var depois = resposta(registro);
        if (depois.hasNonNull("status") && !Objects.equals(antes.get("status"), depois.get("status"))) {
            historico(r, registro, antes.path("status").asText(null), depois.get("status").asText());
        }
        auditar(owner, id == null ? "CRIAR" : "ATUALIZAR", r.rota, registro.id);
        return depois;
    }

    @Transactional
    public void excluir(Recurso r, long owner, long id) {
        if (r.administradoPeloSistema() && r != Recurso.ANEXOS) throw new RegraException("O histórico deste recurso é preservado.");
        repo.bloquearEscrita(owner);
        Registro registro = repo.obter(r.tipo, owner, id);
        for (Recurso dependente : Recurso.values()) {
            if (dependente == Recurso.STATUS || dependente == Recurso.PAGAMENTOS) continue;
            dependente.vinculos.forEach((campo, alvo) -> {
                if (alvo == r && repo.temVinculo(dependente.tipo, owner, campo, id)) {
                    if (r == Recurso.ATIVIDADES && dependente == Recurso.MOVIMENTOS && !temConsumoAtivo(owner, id)) return;
                    throw RegraException.conflito("Arquive ou desvincule os registros relacionados em " + dependente.rota + ".");
                }
            });
        }
        Relacao inversa = switch (r) {
            case PECAS -> Relacao.PECAS;
            case FERRAMENTAS -> Relacao.FERRAMENTAS;
            case ETAPAS -> Relacao.DEPENDENCIAS;
            default -> null;
        };
        if (inversa != null && !repo.inversa(inversa, id).isEmpty()) {
            throw RegraException.conflito("O registro está vinculado a uma atividade ou etapa ativa.");
        }
        if (r == Recurso.PRODUTOS && repo.produtoVinculadoAAtividade(owner, id)) {
            throw RegraException.conflito("O produto está vinculado a uma atividade ativa.");
        }
        if (r == Recurso.PECAS && repo.trabalhoEmAndamento(owner, id)) {
            throw RegraException.conflito("Finalize o trabalho em andamento antes de arquivar a peça.");
        }
        if (registro instanceof Despesa) {
            repo.porVinculo(Pagamento.class, owner, "despesaId", id).forEach(p -> p.excluidoEm = Instant.now());
        }
        registro.excluidoEm = Instant.now();
        if (registro instanceof Manutencao m) atualizarManutencao(m.ownerId, m.ferramentaId);
        auditar(owner, "ARQUIVAR", r.rota, id);
    }

    private Registro converter(Recurso r, Registro atual, ObjectNode dados) {
        try {
            if (atual == null) return json.treeToValue(dados, r.tipo);
            return json.readerForUpdating(atual).readValue(dados);
        } catch (IOException | IllegalArgumentException e) {
            String campo = e instanceof JsonMappingException m && !m.getPath().isEmpty() ? m.getPath().getFirst().getFieldName() : null;
            throw new RegraException(campo == null ? "Dados inválidos." : "Verifique o campo " + campo + ".");
        }
    }

    private static List<Long> links(ObjectNode dados, ObjectNode antes, String campo, boolean habilitado) {
        if (!habilitado) return List.of();
        JsonNode valor = dados.has(campo) ? dados.remove(campo) : antes.get(campo);
        if (valor == null) return List.of();
        if (!valor.isArray() || valor.size() > 100) throw new RegraException("Informe até 100 identificadores em " + campo + ".");
        var ids = new LinkedHashSet<Long>();
        for (JsonNode id : valor) {
            if (!id.isIntegralNumber() || !id.canConvertToLong() || id.asLong() < 1) throw new RegraException("Identificador inválido.");
            ids.add(id.asLong());
        }
        return List.copyOf(ids);
    }

    private List<ProdutoUtilizado> lerProdutosUtilizados(long owner, JsonNode itens) {
        if (!itens.isArray() || itens.size() > 100) throw new RegraException("Informe até 100 produtos utilizados.");
        var produtos = new ArrayList<ProdutoUtilizado>();
        var ids = new HashSet<Long>();
        for (JsonNode item : itens) {
            JsonNode id = item.path("produtoId");
            if (!id.isIntegralNumber() || !id.canConvertToLong() || id.asLong() < 1) throw new RegraException("Produto inválido.");
            String valor = item.path("quantidade").asText();
            if (!valor.matches("[0-9]+(\\.[0-9]+)?")) throw new RegraException("Quantidade utilizada inválida.");
            BigDecimal quantidade = new BigDecimal(valor).stripTrailingZeros();
            if (quantidade.signum() <= 0 || quantidade.scale() > 4 || quantidade.precision() - quantidade.scale() > 12) {
                throw new RegraException("Informe uma quantidade utilizada positiva com até quatro casas decimais.");
            }
            if (!ids.add(id.asLong())) throw new RegraException("Informe cada produto utilizado uma única vez.");
            repo.obter(Produto.class, owner, id.asLong());
            produtos.add(new ProdutoUtilizado(id.asLong(), quantidade));
        }
        return produtos;
    }

    public void validar(Registro registro) {
        var falhas = validator.validate(registro);
        if (!falhas.isEmpty()) {
            var campos = falhas.stream().map(f -> f.getPropertyPath().toString()).distinct().sorted().toList();
            throw new RegraException("Verifique os campos: " + String.join(", ", campos) + ".");
        }
    }

    public void validarVinculos(Recurso r, Registro registro) {
        Long projetoId = vinculo(registro, "projetoId");
        r.vinculos.forEach((campo, alvo) -> {
            Long id = vinculo(registro, campo);
            if (id == null) return;
            Registro alvoRegistro = repo.obter(alvo.tipo, registro.ownerId, id);
            Long outroProjeto = vinculo(alvoRegistro, "projetoId");
            if (projetoId != null && outroProjeto != null && !projetoId.equals(outroProjeto)) {
                throw new RegraException("O vínculo " + campo + " pertence a outro projeto.");
            }
            if (registro instanceof Anexo a && a.pecaId != null && alvoRegistro instanceof Etapa e && !a.pecaId.equals(e.pecaId)) {
                throw new RegraException("A etapa pertence a outra peça.");
            }
        });
    }

    private void validarVinculosFixos(Recurso r, Registro registro, ObjectNode antes) {
        var fixos = switch (r) {
            case ETAPAS -> List.of("projetoId", "pecaId");
            case CHECKLISTS -> List.of("etapaId", "pendenciaId");
            case MANUTENCOES -> List.of("ferramentaId");
            default -> List.of("projetoId");
        };
        for (String campo : fixos) {
            Long atual = vinculo(registro, campo);
            Long anterior = antes.hasNonNull(campo) ? antes.get(campo).asLong() : null;
            if (!Objects.equals(anterior, atual)) throw new RegraException("O vínculo " + campo + " é definido no cadastro.");
        }
    }

    private static Long vinculo(Registro registro, String campo) {
        try { return (Long) registro.getClass().getField(campo).get(registro); }
        catch (NoSuchFieldException e) { return null; }
        catch (IllegalAccessException e) { throw new IllegalStateException(e); }
    }

    private void aplicarRegras(Registro registro, ObjectNode antes, List<Long> pecas, List<Long> ferramentas, List<Long> deps) {
        switch (registro) {
            case Projeto p -> Regras.periodo(p.inicio, p.previsao);
            case Peca p -> {
                if (p.codigo != null && p.codigo.isBlank()) p.codigo = null;
                if (Regras.PECAS_CONCLUIDAS.contains(p.status) && p.conclusao == null) p.conclusao = LocalDate.now(RoncaApplication.ZONE);
            }
            case Atividade a -> {
                Projeto projeto = repo.obter(Projeto.class, a.ownerId, a.projetoId);
                if (!a.maoObraPropria) a.valorHora = java.math.BigDecimal.ZERO;
                else if (a.id == null || !antes.path("maoObraPropria").asBoolean(true)) a.valorHora = projeto.valorHora;
                a.minutosEfetivos = Regras.minutos(a.inicio, a.termino, a.intervaloMinutos);
                if (a.id != null && !a.data.toString().equals(antes.path("data").asText()) && temConsumoAtivo(a.ownerId, a.id)) {
                    throw RegraException.conflito("Estorne o consumo da atividade antes de alterar a data.");
                }
                pecas.forEach(id -> {
                    if (!repo.obter(Peca.class, a.ownerId, id).projetoId.equals(a.projetoId)) {
                        throw new RegraException("As peças devem pertencer ao projeto da atividade.");
                    }
                });
                ferramentas.forEach(id -> repo.obter(Ferramenta.class, a.ownerId, id));
            }
            case Etapa e -> etapa(e, deps);
            case Despesa d -> despesa(d);
            case Manutencao m -> {
                Regras.periodo(m.data, m.proxima);
                if (m.despesaId != null && repo.obter(Despesa.class, m.ownerId, m.despesaId).valorTotal.compareTo(m.custo) != 0) {
                    throw new RegraException("O custo da manutenção deve ser igual ao lançamento vinculado.");
                }
            }
            case Pendencia p -> {
                Regras.periodo(p.inicio, p.prazo);
                if ("CONCLUIDO".equals(p.status)) {
                    if (p.etapaId != null && !"CONCLUIDO".equals(repo.obter(Etapa.class, p.ownerId, p.etapaId).status)) {
                        throw new RegraException("Conclua primeiro a etapa vinculada.");
                    }
                    conferirChecklist(p.ownerId, "pendenciaId", p.id);
                }
            }
            case Checklist c -> {
                if ((c.etapaId == null) == (c.pendenciaId == null)) throw new RegraException("Informe uma etapa ou uma pendência.");
                String status = c.etapaId != null ? repo.obter(Etapa.class, c.ownerId, c.etapaId).status :
                    repo.obter(Pendencia.class, c.ownerId, c.pendenciaId).status;
                if ("CONCLUIDO".equals(status) && !c.concluido) throw new RegraException("Reabra a tarefa antes de incluir itens pendentes.");
            }
            default -> { }
        }
    }

    private void etapa(Etapa e, List<Long> deps) {
        Regras.periodo(e.inicio, e.prazo);
        if (e.peso < 1 || e.peso > 100 || e.complexidade < 1 || e.complexidade > 10) {
            throw new RegraException("Use peso de 1 a 100 e complexidade de 1 a 10.");
        }
        for (long id : deps) {
            Etapa requisito = repo.obter(Etapa.class, e.ownerId, id);
            if (!requisito.projetoId.equals(e.projetoId)) throw new RegraException("A dependência deve pertencer ao mesmo projeto.");
            if (e.id != null && alcanca(id, e.id)) throw new RegraException("A dependência criaria um ciclo.");
            if (("CONCLUIDO".equals(e.status) || "EM_ANDAMENTO".equals(e.status)) && !"CONCLUIDO".equals(requisito.status)) {
                throw new RegraException("Conclua as dependências antes de iniciar ou concluir a etapa.");
            }
        }
        if ("CONCLUIDO".equals(e.status)) conferirChecklist(e.ownerId, "etapaId", e.id);
        else if (e.id != null && repo.inversa(Relacao.DEPENDENCIAS, e.id).stream()
            .map(id -> repo.obter(Etapa.class, e.ownerId, id))
            .anyMatch(d -> Set.of("CONCLUIDO", "EM_ANDAMENTO").contains(d.status))) {
            throw new RegraException("Reabra ou pause as etapas dependentes antes de retornar esta etapa.");
        }
        if (e.id != null && !"CONCLUIDO".equals(e.status) && repo.porVinculo(Pendencia.class, e.ownerId, "etapaId", e.id)
            .stream().anyMatch(p -> "CONCLUIDO".equals(p.status))) {
            throw new RegraException("Reabra as pendências dependentes antes de retornar esta etapa.");
        }
    }

    private boolean alcanca(long origem, long alvo) {
        var fila = new ArrayDeque<Long>();
        var vistos = new HashSet<Long>();
        fila.add(origem);
        while (!fila.isEmpty()) {
            long atual = fila.remove();
            if (atual == alvo) return true;
            if (vistos.add(atual)) fila.addAll(repo.destinos(Relacao.DEPENDENCIAS, atual));
        }
        return false;
    }

    private void conferirChecklist(long owner, String campo, Long id) {
        if (id != null && repo.porVinculo(Checklist.class, owner, campo, id).stream().anyMatch(c -> !c.concluido)) {
            throw new RegraException("Conclua todos os itens do checklist primeiro.");
        }
    }

    private boolean temConsumoAtivo(long owner, long atividade) {
        var movimentos = repo.porVinculo(Movimento.class, owner, "atividadeId", atividade);
        var estornados = new HashSet<Long>();
        movimentos.stream().filter(m -> m.origemId != null).forEach(m -> estornados.add(m.origemId));
        return movimentos.stream().anyMatch(m -> "CONSUMO".equals(m.tipo) && !estornados.contains(m.id));
    }

    private void despesa(Despesa d) {
        Regras.positivo(d.quantidade, "A quantidade");
        d.valorTotal = Regras.dinheiro(d.quantidade, d.valorUnitario);
        if ("PAGA".equals(d.status)) {
            if (d.dataPagamento == null) d.dataPagamento = LocalDate.now(RoncaApplication.ZONE);
            Regras.periodo(d.data, d.dataPagamento);
        } else d.dataPagamento = null;
        if (d.id == null) return;
        for (Movimento m : repo.porVinculo(Movimento.class, d.ownerId, "despesaId", d.id)) {
            if (!"ESTOQUE".equals(d.destinacao) || "PREVISTA".equals(d.status) || d.valorTotal.compareTo(Regras.dinheiro(m.quantidade, m.valorUnitario)) != 0) {
                throw new RegraException("O valor registrado na entrada de estoque precisa ser preservado.");
            }
        }
        for (Manutencao m : repo.porVinculo(Manutencao.class, d.ownerId, "despesaId", d.id)) {
            if (d.valorTotal.compareTo(m.custo) != 0) throw new RegraException("O valor precisa corresponder à manutenção vinculada.");
        }
    }

    private void atualizarManutencao(long owner, long ferramentaId) {
        var ferramenta = repo.obter(Ferramenta.class, owner, ferramentaId);
        var ultima = repo.porVinculo(Manutencao.class, owner, "ferramentaId", ferramentaId).stream()
            .max(Comparator.comparing((Manutencao m) -> m.data).thenComparing(m -> m.id));
        ferramenta.ultimaManutencao = ultima.map(m -> m.data).orElse(null);
        ferramenta.proximaManutencao = ultima.map(m -> m.proxima).orElse(null);
    }

    private void sincronizarPagamento(Despesa d) {
        var pagamentos = repo.porVinculo(Pagamento.class, d.ownerId, "despesaId", d.id);
        if (!"PAGA".equals(d.status)) {
            pagamentos.forEach(p -> p.excluidoEm = Instant.now());
            return;
        }
        Pagamento p;
        if (pagamentos.isEmpty()) {
            // O registro anterior pode ter sido arquivado ao reabrir a despesa.
            p = new Pagamento();
            p.ownerId = d.ownerId;
            p.despesaId = d.id;
        } else p = pagamentos.getFirst();
        p.excluidoEm = null;
        p.data = d.dataPagamento;
        p.forma = d.formaPagamento;
        p.valor = d.valorTotal;
        if (p.id == null) repo.incluir(p);
    }

    public ObjectNode resposta(Registro registro) {
        ObjectNode node = json.valueToTree(registro);
        if (registro instanceof Atividade a) {
            node.set("pecaIds", json.valueToTree(repo.destinos(Relacao.PECAS, a.id)));
            node.set("ferramentaIds", json.valueToTree(repo.destinos(Relacao.FERRAMENTAS, a.id)));
            node.set("produtosUtilizados", json.valueToTree(repo.produtosUtilizados(a.ownerId, a.id)));
        }
        if (registro instanceof Etapa e) node.set("dependenciaIds", json.valueToTree(repo.destinos(Relacao.DEPENDENCIAS, e.id)));
        if (registro instanceof Produto p) node.put("estoqueBaixo", p.quantidadeDisponivel.compareTo(p.estoqueMinimo) <= 0);
        return node;
    }

    private void historico(Recurso r, Registro registro, String anterior, String atual) {
        var h = new HistoricoStatus();
        h.ownerId = registro.ownerId;
        h.recurso = r.rota;
        h.registroId = registro.id;
        h.projetoId = registro instanceof Projeto ? registro.id : vinculo(registro, "projetoId");
        h.anterior = anterior;
        h.atual = atual;
        repo.incluir(h);
    }

    @Transactional
    public void auditar(long owner, String acao, String recurso, long id) {
        var a = new Auditoria();
        a.ownerId = owner;
        a.acao = acao;
        a.recurso = recurso;
        a.registroId = id;
        repo.incluir(a);
        LOG.info("oficina owner={} acao={} recurso={} id={}", owner, acao, recurso, id);
    }

    @Transactional
    public void prepararCatalogos(long owner) {
        Map<Recurso, List<String>> catalogos = Map.of(
            Recurso.CAT_PECAS, List.of("Funilaria", "Pintura", "Motor", "Transmissão", "Suspensão", "Freios",
                "Sistema elétrico", "Interior", "Acabamento", "Estrutura e chassi"),
            Recurso.TIPOS, List.of("Desmontagem", "Remoção de ferrugem", "Corte de chapa", "Soldagem", "Desamassamento",
                "Aplicação de massa plástica", "Lixamento", "Aplicação de wash primer", "Aplicação de primer PU",
                "Pintura", "Aplicação de verniz", "Polimento", "Montagem", "Inspeção final"),
            Recurso.CAT_DESPESAS, List.of("Peças", "Materiais", "Ferramentas", "Equipamentos", "Serviços terceirizados",
                "Transporte", "Fretes", "Manutenção de equipamentos", "Mão de obra", "Outras despesas"),
            Recurso.CAT_PRODUTOS, List.of("Tintas e primários", "Abrasivos", "Chaparia", "Soldagem", "Limpeza", "Consumíveis"),
            Recurso.CAT_FERRAMENTAS, List.of("Ferramentas manuais", "Elétricas", "Pneumáticas", "Equipamentos", "Medição"));
        catalogos.forEach((r, nomes) -> nomes.forEach(nome -> {
            Registro item = converter(r, null, json.createObjectNode().put("nome", nome));
            if (item instanceof CategoriaDespesa c) c.natureza = switch (nome) {
                case "Peças" -> "PECAS";
                case "Materiais" -> "MATERIAIS";
                case "Ferramentas", "Equipamentos", "Manutenção de equipamentos" -> "FERRAMENTAS";
                case "Mão de obra" -> "MAO_DE_OBRA";
                default -> "OUTRAS";
            };
            item.ownerId = owner;
            repo.incluir(item);
        }));
    }
}
