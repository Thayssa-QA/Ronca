package br.com.ronca.controller;

import br.com.ronca.dto.ContaDtos.*;
import br.com.ronca.service.Contas;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class ContaController {
    private final Contas contas;
    private final boolean demo;

    ContaController(Contas contas, @Value("${ronca.demo}") boolean demo) {
        this.contas = contas;
        this.demo = demo;
    }

    static long owner(Jwt jwt) { return Long.parseLong(jwt.getSubject()); }

    @GetMapping("/configuracao")
    Map<String, Boolean> configuracao() { return Map.of("cadastro", contas.cadastroAberto(), "demo", demo); }

    @PostMapping("/cadastro") @ResponseStatus(HttpStatus.CREATED)
    Sessao cadastro(@Valid @RequestBody Cadastro pedido) { return contas.cadastrar(pedido); }

    @PostMapping("/login")
    Sessao login(@Valid @RequestBody Login pedido) { return contas.login(pedido); }

    @GetMapping("/me") @SecurityRequirement(name = "jwt")
    Perfil perfil(@AuthenticationPrincipal Jwt jwt) { return contas.consultar(owner(jwt)); }

    @PatchMapping("/me") @SecurityRequirement(name = "jwt")
    Perfil atualizar(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Atualizacao pedido) {
        return contas.atualizar(owner(jwt), pedido);
    }
}
