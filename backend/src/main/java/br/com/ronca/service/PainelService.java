package br.com.ronca.service;

import br.com.ronca.RoncaApplication;
import br.com.ronca.dto.PainelDtos.*;
import br.com.ronca.entity.*;
import br.com.ronca.repository.OficinaRepository;
import br.com.ronca.repository.OficinaRepository.Relacao;
import java.math.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import java.util.function.*;
import java.util.stream.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class PainelService {
    private static final BigDecimal ZERO = BigDecimal.ZERO;
    private static final BigDecimal CEM = BigDecimal.valueOf(100);
    private final OficinaRepository repo;

    public PainelService(OficinaRepository repo) { this.repo = repo; }

    public Painel painel(long owner, Filtro f) {
        Dados d = consultar(owner, f);
        LocalDate hoje = LocalDate.now(RoncaApplication.ZONE);
        var recebidas = d.despesas.stream().filter(x -> "PAGA".equals(x.status) && f.inclui(x.dataPagamento)).toList();
        var compras = d.despesas.stream().filter(x -> !"ESTOQUE".equals(x.destinacao) && !"PREVISTA".equals(x.status) && f.inclui(x.data)).toList();
        BigDecimal orcamento = somar(d.projetos, p -> p.orcamento);
        BigDecimal caixa = somar(recebidas, x -> x.valorTotal);
        BigDecimal previsto = somar(d.despesas.stream().filter(x -> "PREVISTA".equals(x.status) && f.inclui(x.data)).toList(), x -> x.valorTotal);
        BigDecimal pendente = somar(d.despesas.stream().filter(x -> "PENDENTE".equals(x.status) && f.inclui(x.data)).toList(), x -> x.valorTotal);
        BigDecimal materiais = somar(d.materiais, Material::custo);
        BigDecimal maoObra = somar(d.atividades, a -> Regras.custoHora(a.minutosEfetivos, a.valorHora));
        BigDecimal custo = somar(compras, x -> x.valorTotal).add(materiais).add(maoObra);
        BigDecimal progresso = progresso(d.etapas, x -> "CONCLUIDO".equals(x.status));
        BigDecimal estimativa = custo.add(previsto);
        if (progresso.signum() > 0) estimativa = estimativa.max(custo.multiply(CEM).divide(progresso, 2, RoundingMode.HALF_UP));
        else estimativa = estimativa.max(somar(d.pecas, p -> p.custoEstimado));
        long minutos = d.atividades.stream().mapToLong(a -> a.minutosEfetivos).sum();
        long dias = d.atividades.stream().map(a -> a.data).distinct().count();

        var gastosMes = new TreeMap<YearMonth, BigDecimal[]>();
        recebidas.forEach(x -> mensal(gastosMes, x.dataPagamento, 0, x.valorTotal));
        compras.forEach(x -> mensal(gastosMes, x.data, 1, x.valorTotal));
        d.materiais.forEach(m -> mensal(gastosMes, m.atividade.data, 1, m.custo));
        d.atividades.forEach(a -> mensal(gastosMes, a.data, 1, Regras.custoHora(a.minutosEfetivos, a.valorHora)));
        preencherMeses(gastosMes, f, hoje);
        var gastos = gastosMes.entrySet().stream().map(e -> new Gasto(e.getKey().toString(), e.getValue()[0], e.getValue()[1])).toList();

        var porCategoria = new HashMap<String, BigDecimal>();
        recebidas.forEach(x -> somar(porCategoria, d.categoriasDespesa.get(x.categoriaId).nome, x.valorTotal));
        var porPeca = new HashMap<String, BigDecimal>();
        compras.forEach(x -> {
            if (x.pecaId != null && d.pecasMapa.containsKey(x.pecaId)) {
                somar(porPeca, nomePeca(d.pecasMapa.get(x.pecaId)), x.valorTotal);
            }
        });
        d.materiais.forEach(x -> ratear(d, x.atividade, x.custo, porPeca, p -> nomePeca(p)));
        d.atividades.forEach(a -> ratear(d, a, Regras.custoHora(a.minutosEfetivos, a.valorHora), porPeca, PainelService::nomePeca));
        var horasPecas = new HashMap<String, BigDecimal>();
        var horasCategorias = new HashMap<String, BigDecimal>();
        var semanas = new TreeMap<String, BigDecimal>();
        var meses = new TreeMap<String, BigDecimal>();
        var atividadesLongas = new HashMap<String, BigDecimal>();
        var calendario = new TreeMap<LocalDate, long[]>();
        d.atividades.forEach(a -> {
            BigDecimal tempo = BigDecimal.valueOf(a.minutosEfetivos);
            ratear(d, a, tempo, horasPecas, PainelService::nomePeca);
            ratear(d, a, tempo, horasCategorias, p -> d.categoriasPeca.get(p.categoriaId).nome);
            somar(semanas, a.data.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString(), tempo);
            somar(meses, YearMonth.from(a.data).toString(), tempo);
            somar(atividadesLongas, a.descricao + " · #" + a.id, tempo);
            long[] intensidade = calendario.computeIfAbsent(a.data, k -> new long[3]);
            intensidade[0] += a.minutosEfetivos;
            intensidade[1]++;
        });

        var tarefas = new ArrayList<Gantt>();
        d.etapas.forEach(x -> tarefas.add(new Gantt(x.id, "etapas", x.nome, d.projetosMapa.get(x.projetoId).nome,
            x.status, x.prioridade, x.inicio, x.prazo, d.dependencias.getOrDefault(x.id, List.of()))));
        d.pendencias.forEach(x -> tarefas.add(new Gantt(x.id, "pendencias", x.nome, d.projetosMapa.get(x.projetoId).nome,
            x.status, x.prioridade, x.inicio, x.prazo, x.etapaId == null ? List.of() : List.of(x.etapaId))));
        tarefas.sort(Comparator.comparing(Gantt::fim, Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(Gantt::nome));
        tarefas.forEach(t -> {
            LocalDate data = t.fim() == null ? t.inicio() : t.fim();
            if (data != null) calendario.computeIfAbsent(data, k -> new long[3])[2]++;
        });
        var intensidade = calendario.entrySet().stream()
            .map(e -> new Intensidade(e.getKey(), e.getValue()[0], e.getValue()[1], e.getValue()[2])).toList();

        var status = new HashMap<String, BigDecimal>();
        d.pecas.forEach(p -> somar(status, p.status, BigDecimal.ONE));
        long finalizadas = d.pecas.stream().filter(p -> Regras.PECAS_CONCLUIDAS.contains(p.status)).count();
        long ajustes = d.pecas.stream().filter(p -> "NECESSITA_AJUSTES".equals(p.status)).count();
        long atrasadas = tarefas.stream().filter(t -> t.fim() != null && t.fim().isBefore(hoje) && !"CONCLUIDO".equals(t.status())).count();
        long decorridos = d.projetos.stream().map(p -> p.inicio).filter(Objects::nonNull).min(LocalDate::compareTo)
            .map(i -> Math.max(0, ChronoUnit.DAYS.between(i, hoje))).orElse(0L);
        LocalDate previsao = d.projetos.stream().filter(p -> !Set.of("CANCELADA", "CONCLUIDA").contains(p.status))
            .map(p -> p.previsao).filter(Objects::nonNull).max(LocalDate::compareTo).orElse(null);

        var projetos = d.projetos.stream().map(p -> {
            Veiculo v = d.veiculos.get(p.veiculoId);
            var listaPecas = d.pecas.stream().filter(x -> x.projetoId.equals(p.id)).toList();
            long prontas = listaPecas.stream().filter(x -> Regras.PECAS_CONCLUIDAS.contains(x.status)).count();
            var etapas = d.etapas.stream().filter(x -> x.projetoId.equals(p.id)).toList();
            return new Andamento(p.id, p.nome, v.marca + " " + v.modelo + " " + v.ano, p.status, p.previsao,
                progresso(etapas, x -> "CONCLUIDO".equals(x.status)), prontas, listaPecas.size(), d.capas.get(p.id));
        }).toList();

        var recentes = d.atividades.stream().sorted(Comparator.comparing((Atividade a) -> a.data).reversed()
            .thenComparing(a -> a.inicio, Comparator.reverseOrder())).limit(8)
            .map(a -> new Recente(a.id, a.descricao, a.data, a.responsavel, a.minutosEfetivos,
                d.projetosMapa.get(a.projetoId).nome, d.tipos.get(a.tipoServicoId).nome)).toList();

        var resumo = new Resumo(orcamento, caixa, orcamento.subtract(caixa), orcamento.signum() == 0 ? ZERO : percentual(caixa, orcamento),
            previsto, pendente, custo, materiais, natureza(d, recebidas, "MATERIAIS"), natureza(d, recebidas, "FERRAMENTAS"),
            natureza(d, compras, "MAO_DE_OBRA").add(maoObra), maoObra, minutos == 0 ? ZERO :
                custo.multiply(BigDecimal.valueOf(60)).divide(BigDecimal.valueOf(minutos), 2, RoundingMode.HALF_UP),
            estimativa, minutos, dias, dias == 0 ? ZERO : BigDecimal.valueOf(minutos).divide(BigDecimal.valueOf(dias), 1, RoundingMode.HALF_UP),
            finalizadas, d.pecas.size() - finalizadas, ajustes, atrasadas, progresso, decorridos, previsao);
        return new Painel(resumo, gastos, ranking(porCategoria), ranking(porPeca), serie(semanas), serie(meses),
            ranking(horasCategorias), ranking(horasPecas), ranking(atividadesLongas), ranking(status),
            evolucao(owner, d, gastosMes.keySet(), hoje), intensidade, tarefas, projetos, recentes,
            projetos.stream().filter(p -> "EM_ANDAMENTO".equals(p.status())).count(),
            d.produtos.values().stream().filter(p -> p.quantidadeDisponivel.compareTo(p.estoqueMinimo) <= 0).count());
    }

    Dados consultar(long owner, Filtro f) {
        Regras.periodo(f.de(), f.ate());
        var projetos = repo.todos(Projeto.class, owner).stream()
            .filter(p -> inclui(f.projetoId(), p.id) && inclui(f.veiculoId(), p.veiculoId)).toList();
        var projetosMapa = mapa(projetos);
        var pecas = repo.todos(Peca.class, owner).stream().filter(p -> projetosMapa.containsKey(p.projetoId)
            && inclui(f.pecaId(), p.id) && inclui(f.categoriaId(), p.categoriaId)).toList();
        var pecasMapa = mapa(pecas);
        boolean restringirPecas = f.pecaId() != null || f.categoriaId() != null;
        var tipos = mapa(repo.todos(TipoServico.class, owner));
        var etapas = repo.todos(Etapa.class, owner).stream()
            .filter(e -> pecasMapa.containsKey(e.pecaId) && inclui(f.tipoServicoId(), e.tipoServicoId)).toList();
        if (f.tipoServicoId() != null) {
            Set<Long> pecasComServico = etapas.stream().map(e -> e.pecaId).collect(Collectors.toSet());
            var idsAtividades = repo.todos(Atividade.class, owner).stream().filter(a -> inclui(f.tipoServicoId(), a.tipoServicoId))
                .map(a -> a.id).collect(Collectors.toSet());
            repo.associacoes(Relacao.PECAS, owner).forEach((id, ps) -> { if (idsAtividades.contains(id)) pecasComServico.addAll(ps); });
            pecas = pecas.stream().filter(p -> pecasComServico.contains(p.id)).toList();
        }
        var etapasPeriodo = etapas.stream().filter(e -> noPeriodo(f, e.inicio, e.prazo)).toList();
        Set<Long> etapaIds = etapas.stream().map(e -> e.id).collect(Collectors.toSet());
        var pendencias = repo.todos(Pendencia.class, owner).stream()
            .filter(p -> projetosMapa.containsKey(p.projetoId) && noPeriodo(f, p.inicio, p.prazo))
            .filter(p -> !(restringirPecas || f.tipoServicoId() != null) || etapaIds.contains(p.etapaId)).toList();
        var vinculosPecas = repo.associacoes(Relacao.PECAS, owner);
        var atividades = repo.todos(Atividade.class, owner).stream()
            .filter(a -> projetosMapa.containsKey(a.projetoId) && f.inclui(a.data) && inclui(f.tipoServicoId(), a.tipoServicoId))
            .filter(a -> !restringirPecas || vinculosPecas.getOrDefault(a.id, List.of()).stream().anyMatch(pecasMapa::containsKey)).toList();
        var atividadeMapa = mapa(atividades);
        var atividadePecas = atividades.stream().flatMap(a -> vinculosPecas.getOrDefault(a.id, List.of()).stream()).collect(Collectors.toSet());
        atividadePecas.addAll(etapas.stream().map(e -> e.pecaId).toList());
        var despesas = repo.todos(Despesa.class, owner).stream()
            .filter(x -> projetosMapa.containsKey(x.projetoId) && inclui(f.categoriaDespesaId(), x.categoriaId))
            .filter(x -> !restringirPecas || pecasMapa.containsKey(x.pecaId))
            .filter(x -> f.tipoServicoId() == null || atividadePecas.contains(x.pecaId)).toList();
        var movimentos = repo.todos(Movimento.class, owner);
        Set<Long> estornados = movimentos.stream().map(m -> m.origemId).filter(Objects::nonNull).collect(Collectors.toSet());
        var produtos = mapa(repo.todos(Produto.class, owner));
        var custos = repo.todos(Consumo.class, owner).stream().collect(Collectors.toMap(c -> c.movimentoId, c -> c.custo));
        var materiais = movimentos.stream().filter(m -> "CONSUMO".equals(m.tipo) && !estornados.contains(m.id))
            .filter(m -> atividadeMapa.containsKey(m.atividadeId)).map(m -> new Material(m, atividadeMapa.get(m.atividadeId),
                produtos.get(m.produtoId), custos.get(m.id))).toList();
        var capas = new HashMap<Long, Long>();
        repo.todos(Anexo.class, owner).stream().filter(a -> a.tipo.startsWith("image/"))
            .filter(a -> a.pecaId == null && a.atividadeId == null && a.etapaId == null && a.despesaId == null)
            .forEach(a -> capas.putIfAbsent(a.projetoId, a.id));
        return new Dados(projetos, projetosMapa, mapa(repo.todos(Veiculo.class, owner)), pecas, mapa(pecas),
            mapa(repo.todos(CategoriaPeca.class, owner)), tipos, etapasPeriodo, pendencias, atividades, despesas,
            mapa(repo.todos(CategoriaDespesa.class, owner)), vinculosPecas, repo.associacoes(Relacao.DEPENDENCIAS, owner),
            materiais, produtos, capas);
    }

    record Material(Movimento movimento, Atividade atividade, Produto produto, BigDecimal custo) {}

    record Dados(List<Projeto> projetos, Map<Long, Projeto> projetosMapa, Map<Long, Veiculo> veiculos,
                 List<Peca> pecas, Map<Long, Peca> pecasMapa, Map<Long, CategoriaPeca> categoriasPeca,
                 Map<Long, TipoServico> tipos, List<Etapa> etapas, List<Pendencia> pendencias, List<Atividade> atividades,
                 List<Despesa> despesas, Map<Long, CategoriaDespesa> categoriasDespesa, Map<Long, List<Long>> atividadePecas,
                 Map<Long, List<Long>> dependencias, List<Material> materiais,
                 Map<Long, Produto> produtos, Map<Long, Long> capas) {}

    private List<Valor> evolucao(long owner, Dados dados, Set<YearMonth> meses, LocalDate hoje) {
        var historico = repo.todos(HistoricoStatus.class, owner).stream().filter(h -> "etapas".equals(h.recurso))
            .sorted(Comparator.comparing(h -> h.criadoEm)).collect(Collectors.groupingBy(h -> h.registroId));
        return meses.stream().map(mes -> {
            LocalDate data = mes.atEndOfMonth().isAfter(hoje) ? hoje : mes.atEndOfMonth();
            var etapas = dados.etapas.stream().filter(e -> !e.criadoEm.atZone(RoncaApplication.ZONE).toLocalDate().isAfter(data)).toList();
            BigDecimal valor = progresso(etapas, e -> {
                var eventos = historico.getOrDefault(e.id, List.of()).stream()
                    .filter(h -> !h.criadoEm.atZone(RoncaApplication.ZONE).toLocalDate().isAfter(data)).toList();
                return !eventos.isEmpty() && "CONCLUIDO".equals(eventos.getLast().atual);
            });
            return new Valor(mes.toString(), valor);
        }).toList();
    }

    private static boolean inclui(Long filtro, Long id) { return filtro == null || filtro.equals(id); }

    private static boolean noPeriodo(Filtro f, LocalDate inicio, LocalDate fim) {
        if (inicio == null && fim == null) return f.de() == null && f.ate() == null;
        LocalDate de = inicio == null ? fim : inicio;
        LocalDate ate = fim == null ? inicio : fim;
        return (f.de() == null || !ate.isBefore(f.de())) && (f.ate() == null || !de.isAfter(f.ate()));
    }

    private static <T extends Registro> Map<Long, T> mapa(List<T> lista) {
        return lista.stream().collect(Collectors.toMap(r -> r.id, Function.identity()));
    }

    private static <T> BigDecimal somar(List<T> lista, Function<T, BigDecimal> f) {
        return lista.stream().map(f).reduce(ZERO, BigDecimal::add);
    }

    private static BigDecimal natureza(Dados d, List<Despesa> despesas, String natureza) {
        return somar(despesas.stream().filter(x -> natureza.equals(d.categoriasDespesa.get(x.categoriaId).natureza)).toList(),
            x -> x.valorTotal);
    }

    private static BigDecimal percentual(BigDecimal n, BigDecimal denominador) {
        return n.multiply(CEM).divide(denominador, 1, RoundingMode.HALF_UP);
    }

    static BigDecimal progresso(List<Etapa> etapas, Predicate<Etapa> pronta) {
        long total = etapas.stream().mapToLong(e -> (long) e.peso * e.complexidade).sum();
        if (total == 0) return ZERO;
        long feitas = etapas.stream().filter(pronta).mapToLong(e -> (long) e.peso * e.complexidade).sum();
        return percentual(BigDecimal.valueOf(feitas), BigDecimal.valueOf(total));
    }

    private static void preencherMeses(TreeMap<YearMonth, BigDecimal[]> dias, Filtro f, LocalDate hoje) {
        YearMonth fim = f.ate() == null ? YearMonth.from(hoje) : YearMonth.from(f.ate());
        YearMonth inicio = f.de() == null ? fim.minusMonths(5) : YearMonth.from(f.de());
        for (YearMonth mes = inicio.isBefore(fim.minusMonths(119)) ? fim.minusMonths(119) : inicio;
             !mes.isAfter(fim); mes = mes.plusMonths(1)) {
            dias.computeIfAbsent(mes, k -> new BigDecimal[] {ZERO, ZERO});
        }
    }

    private static void mensal(Map<YearMonth, BigDecimal[]> meses, LocalDate data, int posicao, BigDecimal valor) {
        BigDecimal[] item = meses.computeIfAbsent(YearMonth.from(data), k -> new BigDecimal[] {ZERO, ZERO});
        item[posicao] = item[posicao].add(valor);
    }

    private static void somar(Map<String, BigDecimal> mapa, String nome, BigDecimal valor) {
        mapa.merge(nome, valor, BigDecimal::add);
    }

    private static void ratear(Dados dados, Atividade a, BigDecimal valor, Map<String, BigDecimal> mapa, Function<Peca, String> nome) {
        List<Long> ids = dados.atividadePecas.getOrDefault(a.id, List.of());
        if (ids.isEmpty()) return;
        BigDecimal cota = valor.divide(BigDecimal.valueOf(ids.size()), 2, RoundingMode.DOWN);
        BigDecimal resto = valor.subtract(cota.multiply(BigDecimal.valueOf(ids.size())));
        for (int i = 0; i < ids.size(); i++) {
            Peca p = dados.pecasMapa.get(ids.get(i));
            if (p != null) somar(mapa, nome.apply(p), i == 0 ? cota.add(resto) : cota);
        }
    }

    private static String nomePeca(Peca p) { return p.codigo == null || p.codigo.isBlank() ? p.nome : p.nome + " · " + p.codigo; }

    private static List<Valor> ranking(Map<String, BigDecimal> mapa) {
        return mapa.entrySet().stream().sorted(Map.Entry.<String, BigDecimal>comparingByValue().reversed().thenComparing(Map.Entry::getKey))
            .map(e -> new Valor(e.getKey(), e.getValue())).toList();
    }

    private static List<Valor> serie(Map<String, BigDecimal> mapa) {
        return mapa.entrySet().stream().map(e -> new Valor(e.getKey(), e.getValue())).toList();
    }
}
