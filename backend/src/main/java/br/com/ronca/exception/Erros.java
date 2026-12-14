package br.com.ronca.exception;

import jakarta.validation.ConstraintViolationException;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class Erros {
    private static final Logger LOG = LoggerFactory.getLogger(Erros.class);

    @ExceptionHandler(RegraException.class)
    ResponseEntity<Map<String, String>> regra(RegraException e) {
        return resposta(e.status, e.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> validacao(MethodArgumentNotValidException e) {
        var campo = e.getBindingResult().getFieldError();
        return resposta(HttpStatus.BAD_REQUEST, campo == null ? "Dados inválidos." : "Verifique o campo " + campo.getField() + ".");
    }

    @ExceptionHandler({ConstraintViolationException.class, HttpMessageNotReadableException.class,
        org.springframework.web.bind.ServletRequestBindingException.class,
        org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class})
    ResponseEntity<Map<String, String>> formato(Exception e) {
        return resposta(HttpStatus.BAD_REQUEST, "Parâmetros ou dados inválidos.");
    }

    @ExceptionHandler({DataIntegrityViolationException.class, ObjectOptimisticLockingFailureException.class})
    ResponseEntity<Map<String, String>> integridade(Exception e) {
        LOG.info("Operação recusada por integridade ou concorrência: {}", e.getClass().getSimpleName());
        return resposta(HttpStatus.CONFLICT, "O registro está duplicado, vinculado ou foi alterado. Atualize a página.");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> tamanho() {
        return resposta(HttpStatus.PAYLOAD_TOO_LARGE, "O arquivo excede 20 MB.");
    }

    private ResponseEntity<Map<String, String>> resposta(HttpStatus status, String mensagem) {
        return ResponseEntity.status(status).body(Map.of("mensagem", mensagem));
    }
}
