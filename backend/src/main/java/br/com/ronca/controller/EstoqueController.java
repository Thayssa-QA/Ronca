package br.com.ronca.controller;

import br.com.ronca.dto.OperacaoDtos.Estoque;
import br.com.ronca.dto.OperacaoDtos.BaixaEstoque;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@SecurityRequirement(name = "jwt")
public class EstoqueController {
    private final br.com.ronca.service.Estoque estoque;

    EstoqueController(br.com.ronca.service.Estoque estoque) { this.estoque = estoque; }

    @PostMapping("/movimentacoes") @ResponseStatus(HttpStatus.CREATED)
    ObjectNode movimento(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Estoque pedido,
                          @RequestHeader(name = "Idempotency-Key", required = false) String chave) {
        return estoque.movimentar(ContaController.owner(jwt), pedido, chave);
    }

    @PostMapping("/atividades/{id}/baixa-estoque") @ResponseStatus(HttpStatus.CREATED)
    ObjectNode baixaAtividade(@AuthenticationPrincipal Jwt jwt, @PathVariable long id, @Valid @RequestBody BaixaEstoque pedido,
                             @RequestHeader(name = "Idempotency-Key", required = false) String chave) {
        return estoque.baixarDaAtividade(ContaController.owner(jwt), id, pedido, chave);
    }

    @PostMapping("/movimentacoes/{id}/estorno")
    ObjectNode estorno(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return estoque.estornar(ContaController.owner(jwt), id);
    }
}
