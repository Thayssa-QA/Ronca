package br.com.ronca;

import java.time.ZoneId;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class RoncaApplication {
    public static final ZoneId ZONE = ZoneId.of("America/Recife");

    public static void main(String[] args) {
        SpringApplication.run(RoncaApplication.class, args);
    }
}
