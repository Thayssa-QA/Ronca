package br.com.ronca.controller;

import br.com.ronca.dto.Recurso;
import br.com.ronca.service.Estoque;
import br.com.ronca.service.Registros;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@SecurityRequirement(name = "jwt")
public class RegistroController {
    private final Registros dados;
    private final Estoque estoque;

    RegistroController(Registros dados, Estoque estoque) {
        this.dados = dados;
        this.estoque = estoque;
    }

    @GetMapping("/recursos")
    List<Map<String, Object>> recursos() {
        return Arrays.stream(Recurso.values())
            .map(r -> Map.<String, Object>of("rota", r.rota, "editavel", !r.administradoPeloSistema(),
                "filtrosVinculo", r.vinculos.keySet(), "campoData", r.data)).toList();
    }

    @GetMapping("/{recurso}")
    @Operation(summary = "Listar registros", description = "Use pagina (base 0), tamanho (até 100), q, de, ate e os filtros do recurso.")
    Registros.Pagina listar(@AuthenticationPrincipal Jwt jwt, @PathVariable String recurso,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanho,
            @RequestParam Map<String, String> filtros) {
        return dados.listar(Recurso.daRota(recurso), ContaController.owner(jwt), filtros, pagina, tamanho);
    }

    @GetMapping("/{recurso}/{id}")
    ObjectNode consultar(@AuthenticationPrincipal Jwt jwt, @PathVariable String recurso, @PathVariable long id) {
        return dados.consultar(Recurso.daRota(recurso), ContaController.owner(jwt), id);
    }

    @PostMapping("/{recurso}") @ResponseStatus(HttpStatus.CREATED)
    ObjectNode incluir(@AuthenticationPrincipal Jwt jwt, @PathVariable String recurso, @RequestBody ObjectNode corpo) {
        long owner = ContaController.owner(jwt);
        if ("produtos".equals(recurso) && corpo.has("estoqueInicial")) return estoque.cadastrarProdutoComEstoque(owner, corpo);
        return dados.salvar(Recurso.daRota(recurso), owner, null, corpo);
    }

    @PostMapping("/projetos/novo-carro") @ResponseStatus(HttpStatus.CREATED)
    ObjectNode novoCarro(@AuthenticationPrincipal Jwt jwt, @RequestBody ObjectNode corpo) {
        return dados.cadastrarCarro(ContaController.owner(jwt), corpo);
    }

    @PatchMapping("/{recurso}/{id}")
    ObjectNode atualizar(@AuthenticationPrincipal Jwt jwt, @PathVariable String recurso, @PathVariable long id,
                         @RequestBody ObjectNode corpo) {
        return dados.salvar(Recurso.daRota(recurso), ContaController.owner(jwt), id, corpo);
    }

    @DeleteMapping("/{recurso}/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    void excluir(@AuthenticationPrincipal Jwt jwt, @PathVariable String recurso, @PathVariable long id) {
        dados.excluir(Recurso.daRota(recurso), ContaController.owner(jwt), id);
    }
}
