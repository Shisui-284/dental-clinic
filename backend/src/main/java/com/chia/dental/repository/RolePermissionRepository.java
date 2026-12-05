package com.chia.dental.repository;

import com.chia.dental.entity.RolePermission;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface RolePermissionRepository extends JpaRepository<RolePermission, Short> {
    Optional<RolePermission> findByRoleName(String roleName);
    List<RolePermission> findAllByOrderByRoleIdAsc();
}

