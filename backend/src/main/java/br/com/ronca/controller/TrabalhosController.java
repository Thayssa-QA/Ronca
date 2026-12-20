package br.com.ronca.controller;

import br.com.ronca.service.Trabalhos;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/trabalhos")
@SecurityRequirement(name = "jwt")
public class TrabalhosController {
    private final Trabalhos trabalhos;

    TrabalhosController(Trabalhos trabalhos) { this.trabalhos = trabalhos; }

    public record Inicio(@NotNull @Positive Long pecaId, @Positive Long antesId, @Size(max = 255) String descricao, @NotNull UUID chave) {}
    public record Fim(@Positive Long depoisId) {}

    @GetMapping
    Trabalhos.Pagina listar(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) Long pecaId,
                            @RequestParam(required = false) Boolean emAndamento, @RequestParam(defaultValue = "0") int pagina,
                            @RequestParam(defaultValue = "12") int tamanho) {
        return trabalhos.listar(ContaController.owner(jwt), pecaId, emAndamento, pagina, tamanho);
    }

    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    Trabalhos.Registro iniciar(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Inicio corpo) {
        return trabalhos.iniciar(ContaController.owner(jwt), corpo.pecaId(), corpo.antesId(), corpo.descricao(), corpo.chave());
    }

    @PostMapping("/{id}/finalizar")
    Trabalhos.Registro finalizar(@AuthenticationPrincipal Jwt jwt, @PathVariable long id, @Valid @RequestBody Fim corpo) {
        return trabalhos.finalizar(ContaController.owner(jwt), id, corpo.depoisId());
    }
}
