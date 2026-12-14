package br.com.ronca.dto;

import jakarta.validation.constraints.*;

public final class ContaDtos {
    private ContaDtos() {}
    public record Login(@NotBlank @Email @Size(max = 254) String email, @NotBlank @Size(max = 72) String senha) {}
    public record Cadastro(@NotBlank @Size(max = 120) String nome, @NotBlank @Email @Size(max = 254) String email,
                           @NotBlank @Size(min = 10, max = 72) String senha) {}
    public record Perfil(Long id, String nome, String email, String perfil) {}
    public record Sessao(String token, Perfil usuario) {}
    public record Atualizacao(@NotBlank @Size(max = 120) String nome, @Size(max = 72) String senhaAtual,
                              @Size(min = 10, max = 72) String novaSenha) {}
}
