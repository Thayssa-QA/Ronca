package br.com.ronca.controller;

import br.com.ronca.dto.PainelDtos.*;
import br.com.ronca.service.PainelService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/dashboard")
@SecurityRequirement(name = "jwt")
public class PainelController {
    private final PainelService painel;
    PainelController(PainelService painel) { this.painel = painel; }

    @GetMapping
    Painel painel(@AuthenticationPrincipal Jwt jwt, @ParameterObject @ModelAttribute Filtro filtro) {
        return painel.painel(ContaController.owner(jwt), filtro);
    }
}
