package br.com.ronca.exception;

import org.springframework.http.HttpStatus;

public class RegraException extends RuntimeException {
    public final HttpStatus status;

    public RegraException(String mensagem) {
        this(HttpStatus.BAD_REQUEST, mensagem);
    }

    public RegraException(HttpStatus status, String mensagem) {
        super(mensagem);
        this.status = status;
    }

    public static RegraException ausente() {
        return new RegraException(HttpStatus.NOT_FOUND, "Registro não encontrado.");
    }

    public static RegraException conflito(String mensagem) {
        return new RegraException(HttpStatus.CONFLICT, mensagem);
    }
}
