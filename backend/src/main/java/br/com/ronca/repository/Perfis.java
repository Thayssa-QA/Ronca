package br.com.ronca.repository;

import br.com.ronca.entity.Perfil;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface Perfis extends JpaRepository<Perfil, Long> {
    Optional<Perfil> findByNome(String nome);
}
