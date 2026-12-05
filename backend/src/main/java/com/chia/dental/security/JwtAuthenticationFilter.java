package com.chia.dental.security;

import com.chia.dental.common.response.ApiResponse;
import com.chia.dental.entity.StaffAccount;
import com.chia.dental.repository.StaffAccountRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Slf4j
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final StaffAccountRepository staffAccountRepository;
    private final RolePermissionService rolePermissionService;
    private final ObjectMapper objectMapper;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            try {
                Claims claims = jwtService.parseClaims(token);
                UserPrincipal principal = jwtService.toPrincipal(claims);

                List<GrantedAuthority> authorities = new ArrayList<>();
                if ("STAFF".equals(principal.getType())) {
                    Optional<StaffAccount> staffOpt = staffAccountRepository.findById(principal.getId());
                    if (staffOpt.isEmpty()) {
                        log.debug("JWT staffId={} không tồn tại", principal.getId());
                        filterChain.doFilter(request, response);
                        return;
                    }
                    StaffAccount staff = staffOpt.get();
                    if (!Boolean.TRUE.equals(staff.getStatus())) {
                        // Tài khoản nhân sự vừa bị Quản lý khóa -> thu hồi phiên ngay lập tức (9.1 Bảo mật)
                        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                        response.setCharacterEncoding("UTF-8");
                        response.getWriter().write(objectMapper.writeValueAsString(
                                ApiResponse.error("AUTH_ACCOUNT_LOCKED", "Tài khoản nhân sự đã bị khóa. Vui lòng liên hệ Quản lý phòng khám.")
                        ));
                        return;
                    }

                    // Đồng bộ vai trò & ma trận quyền chi tiết trực tiếp từ DB (thay đổi ở Q3 có hiệu lực ngay)
                    String liveRole = staff.getRole().getRoleName();
                    List<String> livePerms = rolePermissionService.extractGrantedPermissions(staff.getRole());
                    principal.setRole(liveRole);
                    principal.setUsername(staff.getUsername());
                    principal.setFullName(staff.getFullName());
                    principal.setEmail(staff.getEmail());
                    principal.setPhone(staff.getPhone());
                    principal.setPermissions(livePerms);

                    authorities.add(new SimpleGrantedAuthority("ROLE_" + liveRole));
                    for (String perm : livePerms) {
                        authorities.add(new SimpleGrantedAuthority(perm));
                    }
                } else {
                    authorities.add(new SimpleGrantedAuthority("ROLE_" + principal.getRole()));
                }

                var auth = new UsernamePasswordAuthenticationToken(principal, null, authorities);
                SecurityContextHolder.getContext().setAuthentication(auth);
            } catch (Exception ex) {
                log.debug("Invalid JWT token: {}", ex.getMessage());
            }
        }
        filterChain.doFilter(request, response);
    }
}
