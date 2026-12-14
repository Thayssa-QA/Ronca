package br.com.ronca.service;

import br.com.ronca.RoncaApplication;
import br.com.ronca.dto.ContaDtos.Cadastro;
import br.com.ronca.dto.OperacaoDtos.Upload;
import br.com.ronca.dto.Recurso;
import br.com.ronca.entity.*;
import br.com.ronca.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(name = "ronca.demo", havingValue = "true")
public class Demonstracao implements ApplicationRunner {
    private final Contas contas;
    private final Usuarios usuarios;
    private final OficinaRepository repo;
    private final Registros dados;
    private final Estoque estoque;
    private final Arquivos arquivos;
    private final ObjectMapper json;
    private final String senha;

    Demonstracao(Contas contas, Usuarios usuarios, OficinaRepository repo, Registros dados, Estoque estoque,
                  Arquivos arquivos, ObjectMapper json, @Value("${ronca.demo-password}") String senha) {
        this.contas = contas;
        this.usuarios = usuarios;
        this.repo = repo;
        this.dados = dados;
        this.estoque = estoque;
        this.arquivos = arquivos;
        this.json = json;
        this.senha = senha;
    }

    @Override @Transactional(rollbackFor = Exception.class)
    public void run(ApplicationArguments args) throws Exception {
        String email = "demo@ronca.local";
        if (usuarios.findByEmail(email).isPresent()) return;
        if (senha.length() < 10) throw new IllegalStateException("Configure RONCA_DEMO_PASSWORD com pelo menos 10 caracteres.");
        long owner = contas.criar(new Cadastro("Oficina Ronca", email, senha), "DEMONSTRACAO").id;
        LocalDate hoje = LocalDate.now(RoncaApplication.ZONE);
        long opala = criar(owner, Recurso.VEICULOS, obj("marca", "Chevrolet", "modelo", "Opala Especial", "ano", 1974,
            "quilometragem", 89210, "corOriginal", "Laranja", "corPretendida", "Laranja metálico", "placa", "DJS-1974",
            "dataAquisicao", hoje.minusMonths(7), "valorAquisicao", 19500));
        long fusca = criar(owner, Recurso.VEICULOS, obj("marca", "Volkswagen", "modelo", "Fusca 1300", "ano", 1976,
            "quilometragem", 66470, "corOriginal", "Azul", "corPretendida", "Azul caiçara"));
        long jeep = criar(owner, Recurso.VEICULOS, obj("marca", "Ford", "modelo", "Jeep Willys", "ano", 1967,
            "corOriginal", "Verde militar", "corPretendida", "Verde militar"));
        long principal = criar(owner, Recurso.PROJETOS, obj("nome", "Opala Especial 1974", "veiculoId", opala, "status", "EM_ANDAMENTO",
            "inicio", hoje.minusMonths(5), "previsao", hoje.plusMonths(2), "orcamento", 48000, "valorHora", 60,
            "descricao", "Restauração da carroceria com revisão mecânica e preservação do acabamento original."));
        long segundo = criar(owner, Recurso.PROJETOS, obj("nome", "Fusca 1300 1976", "veiculoId", fusca, "status", "EM_ANDAMENTO",
            "inicio", hoje.minusMonths(3), "previsao", hoje.plusMonths(4), "orcamento", 22000, "valorHora", 55,
            "descricao", "Recuperação de assoalho, revisão de freios e remontagem do interior."));
        criar(owner, Recurso.PROJETOS, obj("nome", "Jeep Willys 1967", "veiculoId", jeep, "status", "PAUSADA",
            "inicio", hoje.minusMonths(1), "previsao", hoje.plusMonths(6), "orcamento", 12000, "valorHora", 50));

        long funilaria = categoria(owner, CategoriaPeca.class, "Funilaria");
        long motor = categoria(owner, CategoriaPeca.class, "Motor");
        long acab = categoria(owner, CategoriaPeca.class, "Acabamento");
        long chapa = peca(owner, principal, funilaria, "Paralama dianteiro esquerdo", "FUN-01", "RESTAURADA", 3200);
        long capô = peca(owner, principal, funilaria, "Capô dianteiro", "FUN-02", "EM_RESTAURACAO", 2800);
        long bloco = peca(owner, principal, motor, "Bloco do motor 4 cilindros", "MOT-01", "FINALIZADA", 8400);
        long porta = peca(owner, principal, funilaria, "Porta do motorista", "FUN-03", "NECESSITA_AJUSTES", 2100);
        long painel = peca(owner, principal, acab, "Painel de instrumentos", "ACA-01", "AGUARDANDO_COMPRA", 1800);
        long assoalho = peca(owner, segundo, funilaria, "Assoalho lado direito", "FUS-01", "EM_RESTAURACAO", 2600);
        peca(owner, segundo, acab, "Forro das portas", "FUS-02", "AGUARDANDO_AVALIACAO", 650);

        long desmontar = categoria(owner, TipoServico.class, "Desmontagem");
        long soldar = categoria(owner, TipoServico.class, "Soldagem");
        long lixar = categoria(owner, TipoServico.class, "Lixamento");
        long pintar = categoria(owner, TipoServico.class, "Pintura");
        long montar = categoria(owner, TipoServico.class, "Montagem");
        long base = etapa(owner, principal, capô, desmontar, "Desmontagem do conjunto dianteiro", "CONCLUIDO", 4, 4,
            hoje.minusMonths(4), hoje.minusMonths(3), List.of());
        long solda = etapa(owner, principal, chapa, soldar, "Soldagem do paralama", "CONCLUIDO", 5, 7,
            hoje.minusMonths(3), hoje.minusMonths(2), List.of(base));
        etapa(owner, principal, bloco, montar, "Montagem do motor", "CONCLUIDO", 8, 7,
            hoje.minusMonths(2), hoje.minusDays(12), List.of(base));
        long lixa = etapa(owner, principal, capô, lixar, "Preparação do capô para pintura", "EM_ANDAMENTO", 5, 6,
            hoje.minusDays(6), hoje.plusDays(6), List.of(solda));
        etapa(owner, principal, capô, pintar, "Pintura e aplicação de verniz", "A_FAZER", 6, 8,
            hoje.plusDays(9), hoje.plusDays(16), List.of(lixa));
        long alinhar = etapa(owner, principal, porta, montar, "Alinhar porta do motorista", "NECESSITA_AJUSTES", 3, 4,
            hoje.minusDays(12), hoje.minusDays(2), List.of(base));
        etapa(owner, principal, painel, montar, "Revisão do painel de instrumentos", "AGUARDANDO_MATERIAL", 2, 3,
            hoje.plusDays(3), hoje.plusDays(18), List.of());
        etapa(owner, segundo, assoalho, soldar, "Recompor assoalho direito", "EM_ANDAMENTO", 6, 6,
            hoje.minusDays(5), hoje.plusDays(14), List.of());
        criar(owner, Recurso.CHECKLISTS, obj("etapaId", lixa, "descricao", "Conferir alinhamento e superfície", "concluido", true));
        criar(owner, Recurso.CHECKLISTS, obj("etapaId", lixa, "descricao", "Remover pó e desengraxar", "concluido", false));
        criar(owner, Recurso.PENDENCIAS, obj("nome", "Conferir folga das dobradiças", "projetoId", principal,
            "etapaId", alinhar, "prioridade", "ALTA", "status", "EM_REVISAO", "prazo", hoje.plusDays(3)));

        long fornecedor = criar(owner, Recurso.FORNECEDORES, obj("nome", "Casa da Funilaria Recife", "email", "vendas@example.com", "contato", "Mariana"));
        long abrasivo = categoria(owner, CategoriaProduto.class, "Abrasivos");
        long tinta = categoria(owner, CategoriaProduto.class, "Tintas e primários");
        long lixas = criar(owner, Recurso.PRODUTOS, obj("nome", "Lixa P320", "categoriaId", abrasivo, "marca", "Linha Oficina",
            "unidade", "folha", "estoqueMinimo", 10, "fornecedorId", fornecedor));
        long primer = criar(owner, Recurso.PRODUTOS, obj("nome", "Primer PU", "categoriaId", tinta, "unidade", "L",
            "estoqueMinimo", 2, "validade", hoje.plusMonths(9), "fornecedorId", fornecedor));
        long eletricas = categoria(owner, CategoriaFerramenta.class, "Elétricas");
        long lixadeira = criar(owner, Recurso.FERRAMENTAS, obj("nome", "Lixadeira orbital", "categoriaId", eletricas,
            "marca", "Oficina Pro", "modelo", "125 mm", "valorAquisicao", 780, "localizacao", "Armário de preparação",
            "propriedade", "PROPRIA", "proximaManutencao", hoje.plusDays(40)));
        long soldadora = criar(owner, Recurso.FERRAMENTAS, obj("nome", "Soldadora MIG", "categoriaId", eletricas,
            "marca", "Oficina Pro", "quantidade", 1, "propriedade", "ALUGADA"));
        criar(owner, Recurso.MANUTENCOES, obj("ferramentaId", lixadeira, "data", hoje.minusDays(20), "proxima", hoje.plusDays(40),
            "descricao", "Limpeza, revisão da base e troca do filtro", "custo", 95));

        long materiais = categoria(owner, CategoriaDespesa.class, "Materiais");
        long ferramentas = categoria(owner, CategoriaDespesa.class, "Ferramentas");
        long pecas = categoria(owner, CategoriaDespesa.class, "Peças");
        long terceirizado = categoria(owner, CategoriaDespesa.class, "Serviços terceirizados");
        long compraLixas = despesa(owner, principal, materiais, null, hoje.minusMonths(2), "Lixas para preparação", 24, 8, "PAGA", fornecedor);
        long compraPrimer = despesa(owner, principal, materiais, null, hoje.minusMonths(2), "Primer PU para a carroceria", 5, 160, "PAGA", fornecedor);
        despesa(owner, principal, pecas, bloco, hoje.minusMonths(4), "Kit retífica e juntas do motor", 1, 4820, "PAGA", fornecedor);
        despesa(owner, principal, terceirizado, bloco, hoje.minusMonths(3), "Usinagem do bloco e cabeçote", 1, 3450, "PAGA", fornecedor);
        despesa(owner, principal, ferramentas, null, hoje.minusMonths(3), "Lixadeira e consumíveis iniciais", 1, 1350, "PAGA", fornecedor);
        despesa(owner, principal, pecas, porta, hoje.minusMonths(1), "Ferragens e vedação de portas", 1, 722, "PAGA", fornecedor);
        despesa(owner, principal, terceirizado, chapa, hoje.minusMonths(1), "Soldagem e alinhamento da frente", 1, 2680, "PAGA", fornecedor);
        despesa(owner, segundo, pecas, assoalho, hoje.minusDays(10), "Par de chapas de assoalho", 2, 890, "PAGA", fornecedor);
        despesa(owner, principal, materiais, capô, hoje.minusDays(7), "Fundo anticorrosivo para aplicação direta", 1, 620, "PENDENTE", fornecedor);
        despesa(owner, principal, terceirizado, capô, hoje.plusDays(14), "Cabine de pintura", 1, 2400, "PREVISTA", fornecedor);

        movimento(owner, lixas, "ENTRADA", "24", "8", compraLixas, null, hoje.minusMonths(2));
        movimento(owner, primer, "ENTRADA", "5", "160", compraPrimer, null, hoje.minusMonths(2));
        for (int i = 16; i >= 1; i--) {
            boolean especial = i % 4 == 0;
            long p = especial ? segundo : principal;
            long s = especial ? soldar : lixar;
            long parte = especial ? assoalho : (i % 3 == 0 ? chapa : capô);
            LocalDate dia = hoje.minusDays(i * 3L - 2);
            long atividade = criar(owner, Recurso.ATIVIDADES, obj("projetoId", p, "tipoServicoId", s, "data", dia,
                "inicio", "08:00", "termino", i % 2 == 0 ? "13:40" : "12:30", "intervaloMinutos", 30,
                "descricao", especial ? "Soldagem no assoalho" : (i % 3 == 0 ? "Lixamento do paralama" : "Preparação da superfície do capô"),
                "responsavel", i % 2 == 0 ? "Rafael" : "Mariana", "pecaIds", List.of(parte),
                "ferramentaIds", List.of(especial ? soldadora : lixadeira)));
            if (!especial) movimento(owner, lixas, "CONSUMO", i % 3 == 0 ? "2" : "1", null, null, atividade, dia);
            if (i == 1) movimento(owner, primer, "CONSUMO", "1.25", null, null, atividade, dia);
        }
        foto(owner, principal, "opala-antes.webp", "Opala antes da restauração da carroceria.webp", hoje.minusMonths(5), "ANTES");
        foto(owner, principal, "opala.webp", "Opala após a restauração da carroceria.webp", hoje.minusDays(8), "DEPOIS");
    }

    private void foto(long owner, long projeto, String recurso, String nome, LocalDate data, String fase)
        throws java.io.IOException {
        try (var imagem = new ClassPathResource("demo/" + recurso).getInputStream()) {
            arquivos.adicionar(owner, new Upload(projeto, null, null, null, null, data, fase, nome), nome, imagem.readAllBytes());
        }
    }

    private long peca(long owner, long projeto, long categoria, String nome, String codigo, String status, int custo) {
        return criar(owner, Recurso.PECAS, obj("nome", nome, "projetoId", projeto, "categoriaId", categoria, "codigo", codigo,
            "status", status, "custoEstimado", custo, "prioridade", "NORMAL"));
    }

    private long etapa(long owner, long projeto, long peca, long tipo, String nome, String status, int peso, int complexidade,
                       LocalDate inicio, LocalDate prazo, List<Long> dependencias) {
        return criar(owner, Recurso.ETAPAS, obj("nome", nome, "projetoId", projeto, "pecaId", peca, "tipoServicoId", tipo, "status", status,
            "peso", peso, "complexidade", complexidade, "inicio", inicio, "prazo", prazo, "minutosEstimados", 360,
            "minutosRealizados", "CONCLUIDO".equals(status) ? 425 : 0, "dependenciaIds", dependencias));
    }

    private long despesa(long owner, long projeto, long categoria, Long peca, LocalDate data, String descricao, int qtd, int valor,
                         String status, long fornecedor) {
        return criar(owner, Recurso.DESPESAS, obj("projetoId", projeto, "pecaId", peca, "categoriaId", categoria, "data", data,
            "descricao", descricao, "quantidade", qtd, "valorUnitario", valor, "status", status, "fornecedorId", fornecedor,
            "formaPagamento", "Pix", "dataPagamento", "PAGA".equals(status) ? data : null));
    }

    private void movimento(long owner, long produto, String tipo, String quantidade, String valor, Long despesa, Long atividade, LocalDate data) {
        estoque.movimentar(owner, new br.com.ronca.dto.OperacaoDtos.Estoque(produto, tipo, new BigDecimal(quantidade),
            valor == null ? null : new BigDecimal(valor), despesa, atividade, data, null), null);
    }

    private long criar(long owner, Recurso r, ObjectNode corpo) { return dados.salvar(r, owner, null, corpo).get("id").asLong(); }

    private <T extends Registro> long categoria(long owner, Class<T> tipo, String nome) {
        return repo.todos(tipo, owner).stream().filter(r -> json.valueToTree(r).path("nome").asText().equals(nome))
            .findFirst().orElseThrow().id;
    }

    private ObjectNode obj(Object... pares) {
        var objeto = json.createObjectNode();
        for (int i = 0; i < pares.length; i += 2) objeto.set((String) pares[i], json.valueToTree(pares[i + 1]));
        return objeto;
    }
}
