package br.com.ronca.service;

import br.com.ronca.dto.PainelDtos.Filtro;
import br.com.ronca.entity.*;
import br.com.ronca.exception.RegraException;
import br.com.ronca.repository.OficinaRepository;
import br.com.ronca.repository.OficinaRepository.Relacao;
import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class Relatorios {
    private static final Locale BR = Locale.of("pt", "BR");
    private static final DateTimeFormatter DATA_BR = DateTimeFormatter.ofPattern("dd/MM/uuuu");
    private final PainelService painel;
    private final OficinaRepository repo;

    Relatorios(PainelService painel, OficinaRepository repo) {
        this.painel = painel;
        this.repo = repo;
    }

    public enum Tipo {
        FINANCEIRO("Financeiro completo"), HORAS("Horas trabalhadas"), MATERIAIS("Consumo de materiais"),
        FERRAMENTAS("Ferramentas utilizadas"), PENDENTES("Peças pendentes"), RESTAURADAS("Peças restauradas"),
        EVOLUCAO("Evolução do projeto"), HISTORICO("Histórico da restauração");

        final String titulo;
        Tipo(String titulo) { this.titulo = titulo; }

        public static Tipo interpretar(String nome) {
            try { return valueOf(nome.toUpperCase(Locale.ROOT)); }
            catch (IllegalArgumentException e) { throw RegraException.ausente(); }
        }
    }

    public byte[] exportar(long owner, Tipo tipo, String formato, Filtro filtro) throws IOException {
        Tabela tabela = montar(owner, tipo, filtro);
        return switch (formato) {
            case "csv" -> csv(tabela);
            case "pdf" -> pdf(tipo.titulo, tabela);
            default -> throw new RegraException("Selecione CSV ou PDF.");
        };
    }

    private Tabela montar(long owner, Tipo tipo, Filtro f) {
        var d = painel.consultar(owner, f);
        return switch (tipo) {
            case FINANCEIRO -> financeiro(owner, f, d);
            case HORAS -> new Tabela("Data|Projeto|Serviço|Atividade|Responsável|Tempo efetivo|Valor/hora|Mão de obra estimada")
                .preencher(d.atividades(), a -> linha(data(a.data), d.projetosMapa().get(a.projetoId).nome,
                    d.tipos().get(a.tipoServicoId).nome, a.descricao, a.responsavel, tempo(a.minutosEfetivos),
                    reais(a.valorHora), reais(Regras.custoHora(a.minutosEfetivos, a.valorHora))));
            case MATERIAIS -> new Tabela("Data|Projeto|Atividade|Material|Quantidade|Unidade|Valor unitário|Custo")
                .preencher(d.materiais(), m -> linha(data(m.atividade().data), d.projetosMapa().get(m.atividade().projetoId).nome,
                    m.atividade().descricao, m.produto().nome, decimal(m.movimento().quantidade),
                    m.produto().quantidadePorUnidade == null ? m.produto().unidade
                        : "Embalagem de " + decimal(m.produto().quantidadePorUnidade) + " " + m.produto().unidade,
                    reais(m.movimento().valorUnitario), reais(m.custo())));
            case FERRAMENTAS -> ferramentas(owner, f, d);
            case PENDENTES, RESTAURADAS -> new Tabela("Projeto|Código|Peça|Categoria|Status|Prioridade|Prazo|Conclusão|Custo estimado|Custo informado")
                .preencher(d.pecas().stream().filter(p -> Regras.PECAS_CONCLUIDAS.contains(p.status) == (tipo == Tipo.RESTAURADAS))
                    .filter(p -> f.inclui(tipo == Tipo.RESTAURADAS ? p.conclusao : p.previsao)).toList(),
                    p -> linha(d.projetosMapa().get(p.projetoId).nome, p.codigo, p.nome, d.categoriasPeca().get(p.categoriaId).nome,
                        rotulo(p.status), rotulo(p.prioridade), data(p.previsao), data(p.conclusao), reais(p.custoEstimado), reais(p.custoRealizado)));
            case EVOLUCAO -> evolucao(owner, f, d);
            case HISTORICO -> historico(owner, f, d);
        };
    }

    private Tabela financeiro(long owner, Filtro f, PainelService.Dados d) {
        var fornecedores = mapa(repo.todos(Fornecedores.class, owner));
        var resumo = painel.painel(owner, f).resumo();
        var tabela = new Tabela("Data|Projeto|Descrição|Categoria|Fornecedor|Status|Pagamento|Valor")
            .adicionar(linha("", "", "Orçamento", "", "", "", "", reais(resumo.orcamento())))
            .adicionar(linha("", "", "Saldo", "", "", "", "", reais(resumo.saldo())))
            .adicionar(linha("", "", "Desembolso", "", "", "", "", reais(resumo.desembolso())))
            .adicionar(linha("", "", "Custo do projeto no período", "", "", "", "", reais(resumo.custoProjeto())))
            .adicionar(linha("", "", "Material consumido", "", "", "", "", reais(resumo.materiais())))
            .adicionar(linha("", "", "Mão de obra própria estimada", "", "", "", "", reais(resumo.maoObraEstimada())))
            .adicionar(linha("", "", "Pendente de pagamento", "", "", "", "", reais(resumo.pendente())))
            .adicionar(linha("", "", "Despesas previstas", "", "", "", "", reais(resumo.previsto())));
        for (Despesa x : d.despesas()) {
            if (!f.inclui(x.data) && (x.dataPagamento == null || !f.inclui(x.dataPagamento))) continue;
            var fornecedor = x.fornecedorId == null ? null : fornecedores.get(x.fornecedorId);
            String descricao = x.descricao + ("ESTOQUE".equals(x.destinacao) ? " (compra de estoque)" : "");
            tabela.adicionar(linha(data(x.data), d.projetosMapa().get(x.projetoId).nome, descricao, d.categoriasDespesa().get(x.categoriaId).nome,
                fornecedor == null ? "" : fornecedor.nome, rotulo(x.status),
                data(x.dataPagamento) + (x.formaPagamento == null ? "" : " " + x.formaPagamento), reais(x.valorTotal)));
        }
        return tabela;
    }

    private Tabela ferramentas(long owner, Filtro f, PainelService.Dados d) {
        var associacoes = repo.associacoes(Relacao.FERRAMENTAS, owner);
        var ferramentas = mapa(repo.todos(Ferramenta.class, owner));
        var usadas = new HashSet<Long>();
        var tabela = new Tabela("Data|Histórico|Projeto|Ferramenta|Propriedade|Descrição|Custo");
        for (Atividade a : d.atividades()) {
            for (long id : associacoes.getOrDefault(a.id, List.of())) {
                var ferramenta = ferramentas.get(id);
                usadas.add(id);
                tabela.adicionar(linha(data(a.data), "Uso", d.projetosMapa().get(a.projetoId).nome, ferramenta.nome,
                    rotulo(ferramenta.propriedade), a.descricao, ""));
            }
        }
        boolean projetoFiltrado = f.projetoId() != null || f.veiculoId() != null || f.pecaId() != null ||
            f.tipoServicoId() != null || f.categoriaId() != null;
        for (Manutencao m : repo.todos(Manutencao.class, owner)) {
            if (f.inclui(m.data) && (!projetoFiltrado || usadas.contains(m.ferramentaId))) {
                Ferramenta ferramenta = ferramentas.get(m.ferramentaId);
                tabela.adicionar(linha(data(m.data), "Manutenção", "", ferramenta.nome, rotulo(ferramenta.propriedade), m.descricao, reais(m.custo)));
            }
        }
        return tabela;
    }

    private Tabela evolucao(long owner, Filtro f, PainelService.Dados d) {
        var indicadores = painel.painel(owner, f);
        var tabela = new Tabela("Projeto|Serviço ou indicador|Peça|Status|Previsão|Progresso|Tempo previsto|Tempo realizado");
        indicadores.projetos().forEach(p -> tabela.adicionar(linha(p.nome(), "Progresso ponderado", "", rotulo(p.status()),
            data(p.previsao()), decimal(p.progresso()) + "%", "", "")));
        for (Etapa e : d.etapas()) {
            tabela.adicionar(linha(d.projetosMapa().get(e.projetoId).nome, e.nome, d.pecasMapa().get(e.pecaId).nome,
                rotulo(e.status), data(e.prazo), "Peso " + e.peso + " × complexidade " + e.complexidade,
                tempo(e.minutosEstimados), tempo(e.minutosRealizados)));
        }
        return tabela;
    }

    private Tabela historico(long owner, Filtro f, PainelService.Dados d) {
        var tabela = new Tabela("Data|Projeto|Tipo de registro|Descrição|Informações");
        for (Atividade a : d.atividades()) {
            String detalhes = String.join(" | ", Arrays.stream(new String[] {a.responsavel, tempo(a.minutosEfetivos), a.problemas, a.ajustes, a.observacoes})
                .filter(v -> v != null && !v.isBlank()).toList());
            tabela.adicionar(linha(data(a.data), d.projetosMapa().get(a.projetoId).nome, "Diário", a.descricao, detalhes));
        }
        for (HistoricoStatus h : repo.todos(HistoricoStatus.class, owner)) {
            LocalDate data = h.criadoEm.atZone(br.com.ronca.RoncaApplication.ZONE).toLocalDate();
            if (h.projetoId != null && f.inclui(data) && d.projetosMapa().containsKey(h.projetoId)
                && (f.pecaId() == null || ("pecas".equals(h.recurso) && f.pecaId().equals(h.registroId)))) {
                tabela.adicionar(linha(data(data), d.projetosMapa().get(h.projetoId).nome, "Mudança de status",
                    h.recurso + " #" + h.registroId, rotulo(h.anterior) + " → " + rotulo(h.atual)));
            }
        }
        for (Anexo a : repo.todos(Anexo.class, owner)) {
            if (f.inclui(a.data) && d.projetosMapa().containsKey(a.projetoId) && (f.pecaId() == null || f.pecaId().equals(a.pecaId))) {
                tabela.adicionar(linha(data(a.data), d.projetosMapa().get(a.projetoId).nome, "Anexo", a.nome, rotulo(a.fase)));
            }
        }
        tabela.linhas.sort(Comparator.comparing((List<String> l) -> LocalDate.parse(l.getFirst(), DATA_BR)).reversed());
        return tabela;
    }

    private static byte[] csv(Tabela tabela) {
        var buffer = new StringBuilder("\ufeff");
        escreverCsv(buffer, tabela.cabecalho);
        tabela.linhas.forEach(l -> escreverCsv(buffer, l));
        return buffer.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void escreverCsv(StringBuilder buffer, List<String> colunas) {
        buffer.append(colunas.stream().map(s -> {
            String limpo = s.stripLeading();
            if (!limpo.isEmpty() && "=+-@\t\r".indexOf(limpo.charAt(0)) >= 0) s = "'" + s;
            return "\"" + s.replace("\"", "\"\"") + "\"";
        }).collect(Collectors.joining(";"))).append("\r\n");
    }

    private static byte[] pdf(String titulo, Tabela tabela) throws IOException {
        try (var doc = new PDDocument(); var bytes = new ByteArrayOutputStream()) {
            var layout = new PdfTabela(doc, titulo, tabela.cabecalho);
            try {
                if (tabela.linhas.isEmpty()) layout.escrever(linha("Nenhum registro no período selecionado."));
                for (var l : tabela.linhas) layout.escrever(l);
            } finally {
                layout.fechar();
            }
            doc.save(bytes);
            return bytes.toByteArray();
        }
    }

    private static final class PdfTabela {
        private final PDFont regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        private final PDFont bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
        private final PDDocument documento;
        private final String titulo;
        private final List<String> cabecalho;
        private final float largura;
        private PDPageContentStream stream;
        private float y;

        PdfTabela(PDDocument documento, String titulo, List<String> cabecalho) throws IOException {
            this.documento = documento;
            this.titulo = titulo;
            this.cabecalho = cabecalho;
            largura = (PDRectangle.A4.getHeight() - 68) / cabecalho.size();
            pagina();
        }

        void pagina() throws IOException {
            fechar();
            var pagina = new PDPage(new PDRectangle(PDRectangle.A4.getHeight(), PDRectangle.A4.getWidth()));
            documento.addPage(pagina);
            stream = new PDPageContentStream(documento, pagina);
            y = pagina.getMediaBox().getHeight() - 44;
            texto("Ronca Oficina  /  " + titulo, bold, 17, 34, y);
            texto("Página " + documento.getNumberOfPages(), regular, 9, pagina.getMediaBox().getWidth() - 92, 26);
            y -= 31;
            var itens = celulas(cabecalho, bold);
            linhaPdf(itens, 0, altura(itens), bold, true);
        }

        void escrever(List<String> linha) throws IOException {
            var itens = celulas(linha, regular);
            int linhaInicial = 0;
            int total = altura(itens);
            while (linhaInicial < total) {
                int espaco = (int) ((y - 44) / 13);
                if (espaco < 1 || (linhaInicial == 0 && total > espaco && total <= 31)) {
                    pagina();
                    espaco = (int) ((y - 44) / 13);
                }
                int linhas = Math.min(total - linhaInicial, espaco);
                linhaPdf(itens, linhaInicial, linhas, regular, false);
                linhaInicial += linhas;
            }
        }

        private List<List<String>> celulas(List<String> linha, PDFont fonte) throws IOException {
            var itens = new ArrayList<List<String>>();
            for (String item : linha) itens.add(quebrar(item, fonte));
            return itens;
        }

        private List<String> quebrar(String item, PDFont fonte) throws IOException {
            var linhas = new ArrayList<String>();
            StringBuilder linha = new StringBuilder();
            float medida = 0;
            for (int cp : item.codePoints().toArray()) {
                String caractere = CP1252(cp);
                float tamanho = fonte.getStringWidth(caractere) * .009f;
                if (medida + tamanho > largura - 10 && !linha.isEmpty()) {
                    linhas.add(linha.toString());
                    linha.setLength(0);
                    medida = 0;
                }
                linha.append(caractere);
                medida += tamanho;
            }
            linhas.add(linha.toString());
            return linhas;
        }

        private static String CP1252(int cp) {
            if (Character.isWhitespace(cp)) return " ";
            String s = Character.toString(cp);
            return java.nio.charset.Charset.forName("windows-1252").newEncoder().canEncode(s) && !Character.isISOControl(cp) ? s : "?";
        }

        private static int altura(List<List<String>> itens) { return itens.stream().mapToInt(List::size).max().orElse(1); }

        private void linhaPdf(List<List<String>> itens, int inicial, int linhas, PDFont fonte, boolean header) throws IOException {
            float fundo = y - linhas * 13 - 3;
            if (header) {
                stream.setNonStrokingColor(0.89f, 0.90f, 0.91f);
                stream.addRect(34, fundo, largura * cabecalho.size(), linhas * 13 + 8);
                stream.fill();
                stream.setNonStrokingColor(0.12f);
            }
            for (int c = 0; c < itens.size(); c++) {
                for (int l = 0; l < linhas && inicial + l < itens.get(c).size(); l++) {
                    texto(itens.get(c).get(inicial + l), fonte, 9, 39 + c * largura, y - l * 13);
                }
            }
            stream.setStrokingColor(.85f);
            stream.moveTo(34, fundo);
            stream.lineTo(34 + largura * cabecalho.size(), fundo);
            stream.stroke();
            y = fundo - 12;
        }

        private void texto(String s, PDFont fonte, int tamanho, float x, float yTexto) throws IOException {
            stream.beginText();
            stream.setFont(fonte, tamanho);
            stream.newLineAtOffset(x, yTexto);
            stream.showText(s);
            stream.endText();
        }

        void fechar() throws IOException { if (stream != null) stream.close(); }
    }

    private static List<String> linha(String... valores) {
        return Arrays.stream(valores).map(s -> s == null ? "" : s).toList();
    }

    private static String data(LocalDate date) { return date == null ? "" : DATA_BR.format(date); }
    private static String tempo(long minutos) { return "%dh %02dmin".formatted(minutos / 60, minutos % 60); }
    private static String reais(BigDecimal b) { return NumberFormat.getCurrencyInstance(BR).format(b); }
    private static String decimal(BigDecimal b) {
        NumberFormat formato = NumberFormat.getNumberInstance(BR);
        formato.setMaximumFractionDigits(4);
        return formato.format(b);
    }

    private static String rotulo(String status) {
        if (status == null) return "";
        String traducao = switch (status) {
            case "NAO_INICIADA" -> "Não iniciada";
            case "CONCLUIDA" -> "Concluída";
            case "CONCLUIDO" -> "Concluído";
            case "RESTAURADA" -> "Restaurada";
            case "SUBSTITUIDA" -> "Substituída";
            case "PENDENTE_RESTAURACAO" -> "Pendente de restauração";
            case "EM_RESTAURACAO" -> "Em restauração";
            case "NECESSITA_AJUSTES" -> "Necessita de ajustes";
            case "AGUARDANDO_AVALIACAO" -> "Aguardando avaliação";
            case "AGUARDANDO_INSTALACAO" -> "Aguardando instalação";
            case "EM_REVISAO" -> "Em revisão";
            case "PROPRIA" -> "Própria";
            case "SAIDA" -> "Saída";
            default -> null;
        };
        if (traducao != null) return traducao;
        String s = status.toLowerCase(BR).replace('_', ' ');
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    private static <T extends Registro> Map<Long, T> mapa(List<T> itens) {
        return itens.stream().collect(Collectors.toMap(r -> r.id, Function.identity()));
    }

    private static final class Tabela {
        final List<String> cabecalho;
        final List<List<String>> linhas = new ArrayList<>();
        Tabela(String campos) { cabecalho = List.of(campos.split("\\|")); }
        Tabela adicionar(List<String> linha) { linhas.add(linha); return this; }
        <T> Tabela preencher(List<T> itens, Function<T, List<String>> f) { itens.forEach(item -> adicionar(f.apply(item))); return this; }
    }

}
