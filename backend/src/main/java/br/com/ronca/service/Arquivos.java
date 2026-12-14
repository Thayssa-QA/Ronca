package br.com.ronca.service;

import br.com.ronca.RoncaApplication;
import br.com.ronca.dto.OperacaoDtos.Upload;
import br.com.ronca.dto.Recurso;
import br.com.ronca.entity.Anexo;
import br.com.ronca.exception.RegraException;
import br.com.ronca.repository.OficinaRepository;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.LocalDate;
import java.util.*;
import org.slf4j.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;

@Service
public class Arquivos {
    private static final Logger LOG = LoggerFactory.getLogger(Arquivos.class);
    private static final int MAXIMO = 20 * 1024 * 1024;
    private final Path raiz;
    private final OficinaRepository repo;
    private final Registros dados;

    Arquivos(OficinaRepository repo, Registros dados, @Value("${ronca.storage}") String raiz) {
        this.repo = repo;
        this.dados = dados;
        this.raiz = Path.of(raiz).toAbsolutePath().normalize();
    }

    @Transactional
    public ObjectNode adicionar(long owner, Upload pedido, String original, byte[] conteudo) {
        if (conteudo.length == 0 || conteudo.length > MAXIMO) {
            throw new RegraException("Selecione um arquivo de até 20 MB.");
        }
        repo.bloquearEscrita(owner);
        var anexo = new Anexo();
        anexo.ownerId = owner;
        anexo.projetoId = pedido.projetoId();
        anexo.pecaId = pedido.pecaId();
        anexo.etapaId = pedido.etapaId();
        anexo.atividadeId = pedido.atividadeId();
        anexo.despesaId = pedido.despesaId();
        anexo.data = pedido.data() == null ? LocalDate.now(RoncaApplication.ZONE) : pedido.data();
        anexo.fase = pedido.fase() == null ? "GERAL" : pedido.fase();
        anexo.nome = limparNome(pedido.nome() == null || pedido.nome().isBlank() ? original : pedido.nome());
        anexo.tipo = tipo(conteudo);
        if (Set.of("ANTES", "DURANTE", "DEPOIS", "DANO").contains(anexo.fase) && !anexo.tipo.startsWith("image/")) {
            throw new RegraException("Esta fase exige um arquivo de imagem.");
        }
        anexo.chave = UUID.randomUUID().toString();
        anexo.tamanho = (long) conteudo.length;
        dados.validar(anexo);
        dados.validarVinculos(Recurso.ANEXOS, anexo);
        Path destino = caminho(anexo);
        try {
            Files.createDirectories(destino.getParent());
            Files.write(destino, conteudo, StandardOpenOption.CREATE_NEW);
        } catch (IOException e) {
            throw erroDisco(e);
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    try { Files.deleteIfExists(destino); }
                    catch (IOException e) { LOG.error("Não foi possível remover upload após rollback", e); }
                }
            }
        });
        repo.incluir(anexo);
        dados.auditar(owner, "ENVIAR", "anexos", anexo.id);
        return dados.resposta(anexo);
    }

    @Transactional(readOnly = true)
    public Conteudo baixar(long owner, long id) {
        Anexo anexo = repo.obter(Anexo.class, owner, id);
        var arquivo = new FileSystemResource(caminho(anexo));
        if (!arquivo.isReadable()) throw RegraException.ausente();
        return new Conteudo(anexo.nome, anexo.tipo, anexo.tamanho, arquivo);
    }

    public record Conteudo(String nome, String tipo, long tamanho, FileSystemResource recurso) {}

    private Path caminho(Anexo a) {
        return raiz.resolve(a.ownerId.toString()).resolve(UUID.fromString(a.chave).toString());
    }

    private static String limparNome(String nome) {
        if (nome == null) return "anexo";
        String plano = nome.replace('\\', '/');
        String saida = plano.substring(plano.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").strip();
        return saida.isEmpty() ? "anexo" : saida;
    }

    private static String tipo(byte[] b) {
        if (comeca(b, "%PDF-")) return "application/pdf";
        if (b.length >= 3 && b[0] == (byte) 0xff && b[1] == (byte) 0xd8 && b[2] == (byte) 0xff) return "image/jpeg";
        if (b.length >= 8 && b[0] == (byte) 0x89 && new String(b, 1, 7, StandardCharsets.US_ASCII).equals("PNG\r\n\u001a\n")) return "image/png";
        if (comeca(b, "GIF87a") || comeca(b, "GIF89a")) return "image/gif";
        if (b.length >= 12 && comeca(b, "RIFF") && new String(b, 8, 4, StandardCharsets.US_ASCII).equals("WEBP")) return "image/webp";
        throw new RegraException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Envie fotos JPEG, PNG, GIF ou WebP, ou documentos PDF.");
    }

    private static boolean comeca(byte[] bytes, String prefixo) {
        return bytes.length >= prefixo.length() && new String(bytes, 0, prefixo.length(), StandardCharsets.US_ASCII).equals(prefixo);
    }

    private static RegraException erroDisco(IOException e) {
        LOG.error("Falha ao persistir arquivo", e);
        return new RegraException(HttpStatus.INTERNAL_SERVER_ERROR, "Falha no armazenamento do arquivo.");
    }
}
