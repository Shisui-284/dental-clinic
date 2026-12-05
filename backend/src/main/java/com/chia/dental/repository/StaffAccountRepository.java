package com.chia.dental.repository;

import com.chia.dental.entity.StaffAccount;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface StaffAccountRepository extends JpaRepository<StaffAccount, Long> {
    Optional<StaffAccount> findByUsername(String username);
    Optional<StaffAccount> findByEmail(String email);
    Optional<StaffAccount> findByPhone(String phone);
    boolean existsByUsernameIgnoreCase(String username);
    boolean existsByEmailIgnoreCase(String email);
    boolean existsByPhone(String phone);
    long countByRoleRoleNameAndStatusTrue(String roleName);
    List<StaffAccount> findByRoleRoleNameAndStatusTrue(String roleName);
    List<StaffAccount> findAllByOrderByStaffIdAsc();
}
