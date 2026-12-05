package com.chia.dental.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.*;

@Service
public class JwtService {

    private final SecretKey secretKey;
    private final long expirationMs;

    public JwtService(
            @Value("${app.jwt.secret}") String secret,
            @Value("${app.jwt.expiration-ms}") long expirationMs) {
        this.secretKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.expirationMs = expirationMs;
    }

    public String generateStaffToken(Long staffId, String username, String roleName) {
        return generateStaffToken(staffId, username, roleName, List.of());
    }

    public String generateStaffToken(Long staffId, String username, String roleName, List<String> permissions) {
        Date now = new Date();
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("id", staffId);
        claims.put("role", roleName);
        claims.put("type", "STAFF");
        claims.put("permissions", permissions != null ? permissions : List.of());

        return Jwts.builder()
                .subject(username)
                .claims(claims)
                .issuedAt(now)
                .expiration(new Date(now.getTime() + expirationMs))
                .signWith(secretKey)
                .compact();
    }

    public String generateCustomerToken(Long customerId, String phone) {
        Date now = new Date();
        return Jwts.builder()
                .subject(phone)
                .claims(Map.of(
                        "id", customerId,
                        "phone", phone,
                        "role", "CUSTOMER",
                        "type", "CUSTOMER"
                ))
                .issuedAt(now)
                .expiration(new Date(now.getTime() + expirationMs))
                .signWith(secretKey)
                .compact();
    }

    public Claims parseClaims(String token) {
        return Jwts.parser()
                .verifyWith(secretKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public UserPrincipal toPrincipal(Claims claims) {
        List<String> perms = new ArrayList<>();
        Object rawPerms = claims.get("permissions");
        if (rawPerms instanceof Collection<?> col) {
            for (Object item : col) {
                if (item != null && !item.toString().isBlank()) {
                    perms.add(item.toString());
                }
            }
        }
        String type = (String) claims.get("type");
        return UserPrincipal.builder()
                .id(((Number) claims.get("id")).longValue())
                .username(claims.getSubject())
                .phone("CUSTOMER".equals(type) ? claims.getSubject() : null)
                .role((String) claims.get("role"))
                .type(type)
                .permissions(List.copyOf(perms))
                .build();
    }
}
