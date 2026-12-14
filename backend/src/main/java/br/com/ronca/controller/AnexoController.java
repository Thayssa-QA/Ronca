package br.com.ronca.controller;

import br.com.ronca.dto.OperacaoDtos.Upload;
import br.com.ronca.service.Arquivos;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/anexos")
@SecurityRequirement(name = "jwt")
public class AnexoController {
    private final Arquivos arquivos;
    AnexoController(Arquivos arquivos) { this.arquivos = arquivos; }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE) @ResponseStatus(HttpStatus.CREATED)
    ObjectNode upload(@AuthenticationPrincipal Jwt jwt, @Valid @RequestPart Upload dados,
                      @RequestPart MultipartFile arquivo) throws IOException {
        return arquivos.adicionar(ContaController.owner(jwt), dados, arquivo.getOriginalFilename(), arquivo.getBytes());
    }

    @GetMapping("/{id}/arquivo")
    ResponseEntity<Resource> download(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        var arquivo = arquivos.baixar(ContaController.owner(jwt), id);
        var nome = ContentDisposition.attachment().filename(arquivo.nome(), StandardCharsets.UTF_8).build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentLength(arquivo.tamanho())
            .contentType(MediaType.parseMediaType(arquivo.tipo())).header(HttpHeaders.CONTENT_DISPOSITION, nome.toString())
            .header("Content-Security-Policy", "default-src 'none'; sandbox").body(arquivo.recurso());
    }
}
