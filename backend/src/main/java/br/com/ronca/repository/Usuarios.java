package br.com.ronca.repository;

import br.com.ronca.entity.Usuario;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface Usuarios extends JpaRepository<Usuario, Long> {
    Optional<Usuario> findByEmail(String email);
}
