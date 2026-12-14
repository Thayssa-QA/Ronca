package br.com.ronca.service;

import br.com.ronca.config.Seguranca;
import br.com.ronca.dto.ContaDtos.*;
import br.com.ronca.entity.Usuario;
import br.com.ronca.exception.RegraException;
import br.com.ronca.repository.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Contas {
    private final Usuarios usuarios;
    private final Perfis perfis;
    private final PasswordEncoder senhas;
    private final JwtEncoder jwt;
    private final String hashVazio;
    private final Registros dados;
    private final boolean cadastro;

    public Contas(Usuarios usuarios, Perfis perfis, PasswordEncoder senhas, JwtEncoder jwt, Registros dados,
                  @Value("${ronca.registration}") boolean cadastro) {
        this.usuarios = usuarios;
        this.perfis = perfis;
        this.senhas = senhas;
        this.jwt = jwt;
        this.dados = dados;
        this.cadastro = cadastro;
        this.hashVazio = senhas.encode(java.util.UUID.randomUUID().toString());
    }

    public boolean cadastroAberto() { return cadastro; }

    @Transactional
    public Sessao cadastrar(Cadastro pedido) {
        if (!cadastro) throw new RegraException(HttpStatus.FORBIDDEN, "O cadastro está fechado.");
        return sessao(criar(pedido, "GESTOR"));
    }

    @Transactional
    public Usuario criar(Cadastro pedido, String perfil) {
        validarSenha(pedido.senha());
        var usuario = new Usuario();
        usuario.nome = pedido.nome().strip();
        usuario.email = normalizar(pedido.email());
        usuario.senha = senhas.encode(pedido.senha());
        usuario.perfil = perfis.findByNome(perfil).orElseThrow();
        usuario = usuarios.saveAndFlush(usuario);
        dados.prepararCatalogos(usuario.id);
        return usuario;
    }

    @Transactional(readOnly = true)
    public Sessao login(Login pedido) {
        validarSenha(pedido.senha());
        var usuario = usuarios.findByEmail(normalizar(pedido.email()));
        boolean senhaValida = senhas.matches(pedido.senha(), usuario.map(u -> u.senha).orElse(hashVazio));
        if (!senhaValida || usuario.isEmpty()) throw new RegraException(HttpStatus.UNAUTHORIZED, "E-mail ou senha inválidos.");
        return sessao(usuario.get());
    }

    @Transactional(readOnly = true)
    public Perfil consultar(long id) {
        return perfil(usuarios.findById(id).orElseThrow(RegraException::ausente));
    }

    @Transactional
    public Perfil atualizar(long id, Atualizacao pedido) {
        var usuario = usuarios.findById(id).orElseThrow(RegraException::ausente);
        if (pedido.novaSenha() != null) {
            if ("DEMONSTRACAO".equals(usuario.perfil.nome)) {
                throw new RegraException(HttpStatus.FORBIDDEN, "A senha de demonstração é definida pelo administrador.");
            }
            validarSenha(pedido.novaSenha());
            if (pedido.senhaAtual() != null) validarSenha(pedido.senhaAtual());
            if (pedido.senhaAtual() == null || !senhas.matches(pedido.senhaAtual(), usuario.senha)) {
                throw new RegraException("Senha atual inválida.");
            }
            usuario.senha = senhas.encode(pedido.novaSenha());
        }
        usuario.nome = pedido.nome().strip();
        dados.auditar(id, "ATUALIZAR", "conta", id);
        return perfil(usuario);
    }

    private Sessao sessao(Usuario usuario) {
        Instant agora = Instant.now();
        var claims = JwtClaimsSet.builder().issuer(Seguranca.EMISSOR).subject(usuario.id.toString())
            .issuedAt(agora).expiresAt(agora.plus(Duration.ofHours(8))).claim("perfil", usuario.perfil.nome).build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        return new Sessao(jwt.encode(JwtEncoderParameters.from(header, claims)).getTokenValue(), perfil(usuario));
    }

    private static Perfil perfil(Usuario u) { return new Perfil(u.id, u.nome, u.email, u.perfil.nome); }
    private static String normalizar(String s) { return s.strip().toLowerCase(Locale.ROOT); }
    private static void validarSenha(String senha) {
        if (senha.getBytes(StandardCharsets.UTF_8).length > 72) throw new RegraException("A senha deve ter até 72 bytes.");
    }
}
