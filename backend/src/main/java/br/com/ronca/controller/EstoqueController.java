package br.com.ronca.controller;

import br.com.ronca.dto.OperacaoDtos.Estoque;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/movimentacoes")
@SecurityRequirement(name = "jwt")
public class EstoqueController {
    private final br.com.ronca.service.Estoque estoque;

    EstoqueController(br.com.ronca.service.Estoque estoque) { this.estoque = estoque; }

    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    ObjectNode movimento(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Estoque pedido,
                          @RequestHeader(name = "Idempotency-Key", required = false) String chave) {
        return estoque.movimentar(ContaController.owner(jwt), pedido, chave);
    }

    @PostMapping("/{id}/estorno")
    ObjectNode estorno(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return estoque.estornar(ContaController.owner(jwt), id);
    }
}
