package com.chia.dental.repository;

import com.chia.dental.entity.DentalChair;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface DentalChairRepository extends JpaRepository<DentalChair, Long> {
    List<DentalChair> findByStatus(String status);
    List<DentalChair> findAllByOrderByChairIdAsc();
    Optional<DentalChair> findByChairNameIgnoreCase(String chairName);
}
