package com.chia.dental.security;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserPrincipal {
    private Long id;                  // staffId hoặc customerId
    private String username;          // username (staff) hoặc phone (customer)
    private String fullName;          // họ tên hiển thị
    private String email;             // email (staff)
    private String phone;             // SĐT
    private String role;              // MANAGER, RECEPTIONIST, DOCTOR, hoặc CUSTOMER
    private String type;              // STAFF hoặc CUSTOMER
    private List<String> permissions; // danh sách quyền chi tiết đọc từ role_permission (JSONB)
}
