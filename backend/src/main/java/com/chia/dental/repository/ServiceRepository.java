package com.chia.dental.repository;

import com.chia.dental.entity.ServiceEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ServiceRepository extends JpaRepository<ServiceEntity, Long> {
    List<ServiceEntity> findByIsActiveTrueOrderByServiceIdAsc();
    List<ServiceEntity> findByServiceIdInAndIsActiveTrue(List<Long> serviceIds);
    List<ServiceEntity> findAllByOrderByServiceIdAsc();
    Optional<ServiceEntity> findByNameIgnoreCase(String name);
}
