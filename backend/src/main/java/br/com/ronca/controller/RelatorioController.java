package br.com.ronca.controller;

import br.com.ronca.dto.PainelDtos.Filtro;
import br.com.ronca.service.Relatorios;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.io.IOException;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/relatorios")
@SecurityRequirement(name = "jwt")
public class RelatorioController {
    private final Relatorios relatorios;
    RelatorioController(Relatorios relatorios) { this.relatorios = relatorios; }

    @GetMapping("/{tipo}/exportar")
    ResponseEntity<byte[]> exportar(@AuthenticationPrincipal Jwt jwt, @PathVariable String tipo,
        @RequestParam(defaultValue = "csv") String formato, @ParameterObject @ModelAttribute Filtro filtro) throws IOException {
        var codigo = Relatorios.Tipo.interpretar(tipo);
        byte[] arquivo = relatorios.exportar(ContaController.owner(jwt), codigo, formato, filtro);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .contentType("pdf".equals(formato) ? MediaType.APPLICATION_PDF : MediaType.parseMediaType("text/csv;charset=UTF-8"))
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("ronca-" + codigo.name().toLowerCase(java.util.Locale.ROOT) + "." + formato).build().toString())
            .body(arquivo);
    }
}
