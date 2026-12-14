package br.com.ronca.service;

import br.com.ronca.exception.RegraException;
import java.math.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.Set;

public final class Regras {
    public static final Set<String> PECAS_CONCLUIDAS = Set.of("RESTAURADA", "SUBSTITUIDA", "FINALIZADA");

    private Regras() {}

    public static int minutos(LocalTime inicio, LocalTime termino, int intervalo) {
        long total = ChronoUnit.MINUTES.between(inicio, termino);
        if (total < 0) total += 1440;
        if (intervalo < 0 || total <= intervalo) throw new RegraException("O intervalo precisa ser menor que a duração da atividade.");
        return Math.toIntExact(total - intervalo);
    }

    public static BigDecimal dinheiro(BigDecimal quantidade, BigDecimal valorUnitario) {
        return quantidade.multiply(valorUnitario).setScale(2, RoundingMode.HALF_UP);
    }

    public static BigDecimal custoHora(int minutos, BigDecimal valor) {
        return valor.multiply(BigDecimal.valueOf(minutos)).divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
    }

    public static void periodo(LocalDate inicio, LocalDate fim) {
        if (inicio != null && fim != null && fim.isBefore(inicio)) throw new RegraException("A data final deve ser posterior ou igual à inicial.");
    }

    public static void positivo(BigDecimal valor, String campo) {
        if (valor.signum() <= 0) throw new RegraException(campo + " deve ser maior que zero.");
    }
}
