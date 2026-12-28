<div align="center">

# 🦷 CHIA Dental Clinic

**Hệ thống Đặt lịch hẹn & Chăm sóc Khách hàng Nha khoa Toàn diện**

[![Java](https://img.shields.io/badge/Java-21-orange?logo=openjdk&logoColor=white)](https://openjdk.org/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.4.5-6DB33F?logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%2B-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Vanilla JS](https://img.shields.io/badge/Frontend-Vanilla%20JS%20(ES%20Modules)-F7DF1E?logo=javascript&logoColor=black)](#-công-nghệ-sử-dụng)
[![Swagger](https://img.shields.io/badge/OpenAPI-3.0%20Swagger-85EA2D?logo=swagger&logoColor=black)](#5-truy-cập-ứng-dụng)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)](backend/Dockerfile)

*Số hóa trọn vẹn quy trình từ Đặt lịch trực tuyến → Điều phối phòng khám → Hoàn tất điều trị → Chăm sóc khách hàng tự động 360° & Kiểm soát bảo mật RBAC.*

[Tính năng chính](#-tính-năng-chính) •
[Kiến trúc](#-kiến-trúc-hệ-thống) •
[Cài đặt & Chạy cục bộ](#-hướng-dẫn-cài-đặt--chạy-cục-bộ) •
[Tài khoản Demo](#-tài-khoản-thử-nghiệm) •
[Triển khai Cloud](#-triển-khai-cloud-neon--render--vercel)

</div>

---

## 📖 Giới thiệu

**CHIA Dental Clinic** là ứng dụng web quản lý đặt lịch hẹn và chăm sóc khách hàng (CSKH) cho phòng khám nha khoa, được xây dựng theo kiến trúc **Client–Server (REST API + SPA)** với 2 cổng nghiệp vụ tách biệt:

- **Cổng Khách hàng (`#/k1` – `#/k9`)**: Tự đặt lịch online theo khung giờ trống thực tế (tự động tính thời gian dịch vụ + đệm vệ sinh ghế + đệm hồ sơ mới), xác thực OTP 6 số, tải lịch `.ics`, đổi/hủy lịch theo chính sách, theo dõi tiến trình điều trị (`Buổi X/Y`) và gửi đánh giá buổi khám qua đường dẫn một lần (one-time token).
- **Cổng Nhân sự (`#/login`, `#/n2`, `#/l1` – `#/l6`, `#/b1` – `#/b2`, `#/q1` – `#/q5`)**: Phân quyền chi tiết theo 3 vai trò (**Lễ tân**, **Bác sĩ**, **Quản lý**) phục vụ duyệt lịch, tiếp đón vãng lai/cấp cứu, hoàn tất điều trị, CSKH tự động hóa theo SLA 48 giờ làm việc, xử lý phản hồi/khiếu nại cảnh báo đỏ, quản trị hệ thống và kiểm toán (`audit_log`).

---

## 🏗 Kiến trúc hệ thống

```mermaid
flowchart LR
    User["Khách hàng / Nhân sự"] -->|HTTPS| FE["Frontend SPA\n(HTML/CSS/ES Modules · Vercel)"]
    FE -->|REST API + JWT\nMock / Live Adapter| BE["Backend API\n(Spring Boot 3.4.5 · Java 21 · Render Docker)"]
    BE -->|JDBC SSL / HikariCP| DB[("PostgreSQL 16+\nbtree_gist · Neon / Local")]
    BE --> Jobs["Schedulers\nHoldExpiration · CSKH Dispatch\nSLA Overdue · Reconcile"]
    BE -.->|Zalo ZNS / SMS Fallback| Notify["Notification Gateway\n(Zalo ZNS & Mock SMS)"]
```

---

## 🛠 Công nghệ sử dụng

| Lớp | Công nghệ | Chi tiết |
|---|---|---|
| **Backend** | Java 21, Spring Boot 3.4.5 | Spring Web MVC, Spring Data JPA (Hibernate 6), Spring Validation, Spring Scheduling, Lombok |
| **Bảo mật** | Spring Security 6, JJWT 0.12.6 | JWT HS256 (tách token Cổng Khách & Nhân sự), BCrypt, **AES-256-GCM** mã hóa tiền sử bệnh, OTP Rate Limiter, RBAC + Audit Log |
| **Database** | PostgreSQL 16 / 17 / 18 | Extension `btree_gist` chống trùng lịch ghế/bác sĩ, `ddl-auto: validate`, múi giờ `Asia/Ho_Chi_Minh` |
| **Frontend** | Vanilla HTML5 / CSS3 / ES Modules | SPA Hash Router không cần bước build, hỗ trợ chuyển đổi trực tiếp **Mock API ↔ Live API** |
| **API Docs** | Springdoc OpenAPI 3 | Swagger UI tự động tại `/swagger-ui.html` |
| **Deploy** | Docker, Render, Vercel, Neon | Multi-stage Dockerfile (Maven + JRE 21 Alpine), Render Blueprint (`render.yaml`), Vercel static hosting |

---

## ✨ Tính năng chính

### 1. Cổng Khách hàng
- **Đặt lịch trực tuyến thông minh (K1–K6)**:
  - Kiểm tra SĐT & tự động chặn tài khoản thuộc danh sách hạn chế (**Blacklist**).
  - Hỗ trợ đặt lịch cho bản thân hoặc **người thân** (nhiều hồ sơ bệnh nhân dưới 1 SĐT).
  - Tính khung giờ trống động trong **14 ngày tới** (áp dụng quy tắc đặt trước 2 giờ – 30 ngày, đệm vệ sinh ghế 5–10 phút, cộng thêm 15 phút cho bệnh nhân mới).
  - Xác thực **OTP 6 số** (hạn 5 phút, tối đa 5 lần thử, cooldown gửi lại 60 giây) kèm xác nhận đồng ý xử lý dữ liệu (**Consent**).
  - Cơ chế giữ chỗ **`Hold_Until` 30 phút** cho lịch `PENDING` (tự động hết hạn bởi `HoldExpirationJob`) và xuất tệp lịch **`.ics`**.
- **Quản lý lịch & Điều trị (K7–K9)**:
  - Xem lịch sắp tới / lịch sử, tự đổi hoặc hủy lịch khi còn **≥ 4 giờ** trước giờ hẹn.
  - Theo dõi lịch sử khám và **tiến trình điều trị dài hạn (`Buổi X/Y`)** (K8).
  - Trang **đánh giá công khai (K9)** qua one-time token (SHA-256, hạn 14 ngày), không yêu cầu đăng nhập.

### 2. Cổng Lễ tân
- **Duyệt lịch & Điều phối (L1–L3)**:
  - Duyệt/từ chối lịch `PENDING` (chặn duyệt lịch quá hạn giữ chỗ, bắt buộc lý do khi từ chối, cảnh báo nếu bác sĩ có đơn nghỉ).
  - Tạo lịch hộ qua điện thoại/MXH, tiếp nhận khách **vãng lai** (`CHECKED_IN`), tiếp nhận ca **cấp cứu ưu tiên** (`isPriority`), đặt lịch tái khám.
  - Điều phối trong ngày: Check-in (`CONFIRMED → CHECKED_IN`), đánh dấu Không đến (`NO_SHOW`), hoàn tác trạng thái trong ngày kèm lý do.
- **Chăm sóc khách hàng 360° (L4–L6)**:
  - Tra cứu hồ sơ **Customer 360°**, phân loại uy tín (`LOYAL`, `NORMAL`, `WARNING`, `RESTRICTED`), quản lý quyền từ chối nhận tin (**Opt-out** — không bao giờ chặn OTP/tin giao dịch).
  - Xử lý công việc CSKH được giao vòng tròn theo kịch bản (`MINOR_SURGERY`, `PROSTHETIC`, `LONG_TERM`, `GENERAL`) với **SLA 48 giờ làm việc**.
  - Theo dõi lịch sắp đến 48h, ghi nhận cuộc gọi xác nhận, xem nhật ký gửi tin (`notification_log` append-only).
  - Tiếp nhận phản hồi & xử lý **khiếu nại cảnh báo đỏ** (tự động kích hoạt khi đánh giá ≤ 3 sao hoặc phát hiện từ khóa triệu chứng bất thường).

### 3. Cổng Bác sĩ
- **Lịch cá nhân & Nghỉ phép (B1)**: Xem lịch hẹn, ca làm việc, gửi đơn xin nghỉ phép.
- **Hoàn tất điều trị & Hỗ trợ chuyên môn (B2)**:
  - Quy trình hoàn tất khám (UC-14): bắt buộc xác nhận cảnh báo y tế đỏ (`422 MEDICAL_ALERT_UNACKNOWLEDGED`), cập nhật dịch vụ thực tế, cập nhật tiến trình điều trị, khóa hồ sơ sau khi hoàn tất (`409 TREATMENT_RECORD_LOCKED`) và tự động sinh `Care_Task` hậu khám / tái khám.
  - Phản hồi các ca CSKH cần hỗ trợ chuyên môn (`NEEDS_MEDICAL`). Bác sĩ chỉ xem được dữ liệu trong phạm vi bệnh nhân mình khám (`403 ACCESS_DENIED_SCOPE`) và bị che số điện thoại.

### 4. Cổng Quản lý
- **Duyệt nghỉ phép & Xung đột lịch (Q1)**: Phê duyệt đơn nghỉ bác sĩ và xử lý các lịch hẹn bị ảnh hưởng.
- **Quản lý Blacklist (Q2)**: Theo dõi danh sách vi phạm No-show và mở khóa đặc cách kèm lý do.
- **Tài khoản & Ma trận RBAC (Q3)**: Quản trị tài khoản nhân sự và quyền hạn chi tiết theo vai trò.
- **Cấu hình phòng khám & Danh mục (Q4)**: Quản lý dịch vụ, ghế nha, ngày nghỉ lễ và các tham số vận hành động (giờ mở/đóng cửa, thời gian đệm, ngưỡng Blacklist, SLA CSKH...).
- **Báo cáo & Kiểm toán (Q5)**: Báo cáo tổng hợp Đặt lịch & CSKH theo kỳ, xuất **CSV (UTF-8 BOM)**, tra cứu `audit_log` bất biến và kiểm duyệt ẩn/hiện phản hồi, khiếu nại.

<details>
<summary><b>📋 Xem danh sách đầy đủ 26 màn hình trong hệ thống</b></summary>

| Mã màn | Cổng / Vai trò | Chức năng |
|---|---|---|
| `K1` | Khách hàng | Nhập SĐT, kiểm tra Blacklist |
| `K2` | Khách hàng | Chọn người khám (bản thân / người thân) |
| `K3` | Khách hàng | Chọn dịch vụ & bác sĩ, xem dự kiến thời lượng/chi phí |
| `K4` | Khách hàng | Chọn ngày & khung giờ trống động (14 ngày), hỗ trợ đổi lịch |
| `K5` | Khách hàng | Xác thực OTP 6 số + Consent & tạo lịch hẹn |
| `K6` | Khách hàng | Kết quả Chờ xác nhận, đếm ngược `Hold_Until` & tải `.ics` |
| `K7` | Khách hàng | Lịch hẹn của tôi, xem chi tiết, đổi/hủy lịch |
| `K8` | Khách hàng | Lịch sử khám & Tiến trình điều trị (`Buổi X/Y`) |
| `K9` | Công khai | Đánh giá buổi khám qua one-time token (không cần đăng nhập) |
| `account` | Khách hàng | Thông tin tài khoản, quyền riêng tư & Opt-out |
| `login` (`N1`) | Nhân sự | Đăng nhập cổng nhân sự |
| `N2` | Nhân sự (All) | Dashboard tổng quan theo vai trò |
| `L1` | Lễ tân / Quản lý* | Duyệt lịch `PENDING`, từ chối có lý do |
| `L2` | Lễ tân | Tạo lịch hộ / vãng lai / cấp cứu / tái khám |
| `L3` | Lễ tân / Quản lý* | Điều phối trong ngày (Check-in / No-show / Hoàn tác) |
| `L4` | Lễ tân | Hồ sơ khách hàng (Customer 360°) & Opt-out |
| `L5` | Lễ tân | Công việc CSKH, lịch 48h & nhật ký gửi tin |
| `L6` | Lễ tân / Quản lý* | Phản hồi & khiếu nại cảnh báo đỏ |
| `B1` | Bác sĩ | Lịch khám cá nhân, ca làm việc & gửi đơn xin nghỉ |
| `B2` | Bác sĩ | Hoàn tất điều trị (UC-14) & phản hồi hỗ trợ chuyên môn |
| `Q1` | Quản lý | Duyệt đơn nghỉ phép & xử lý xung đột lịch |
| `Q2` | Quản lý | Quản lý Blacklist & mở khóa đặc cách |
| `Q3` | Quản lý | Quản lý tài khoản nhân sự & phân quyền RBAC |
| `Q4` | Quản lý | Quản trị dịch vụ, ghế nha, ngày lễ & cấu hình phòng khám |
| `Q5` | Quản lý | Báo cáo tổng hợp (CSV), kiểm toán Audit Log & kiểm duyệt ẩn nội dung |
| `forbidden` | Hệ thống | Trang thông báo từ chối truy cập (403) |

*\*Quản lý truy cập L1, L3, L6 ở chế độ giám sát / kiểm duyệt theo ma trận RBAC.*

</details>

---

## 🖼 Một số giao diện minh họa

<table>
  <tr>
    <td align="center">
      <img src="frontend/shots/k1.png" alt="K1 - Đặt lịch khách hàng" width="420"/><br/>
      <sub><b>K1</b> — Nhập SĐT & Kiểm tra Blacklist</sub>
    </td>
    <td align="center">
      <img src="frontend/shots/k4.png" alt="K4 - Chọn khung giờ trống" width="420"/><br/>
      <sub><b>K4</b> — Chọn ngày & khung giờ trống động</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="frontend/shots/l1.png" alt="L1 - Duyệt lịch hẹn" width="420"/><br/>
      <sub><b>L1</b> — Lễ tân duyệt lịch hẹn PENDING</sub>
    </td>
    <td align="center">
      <img src="frontend/shots/l3.png" alt="L3 - Điều phối trong ngày" width="420"/><br/>
      <sub><b>L3</b> — Điều phối Check-in / No-show trong ngày</sub>
    </td>
  </tr>
</table>

---

## 📂 Cấu trúc thư mục

```text
dental-clinic/
├── backend/                        # Spring Boot 3.4.5 REST API (Java 21 + Maven)
│   ├── src/main/java/com/chia/dental/
│   │   ├── admin/                  # Quản trị nhân sự, cấu hình, dashboard
│   │   ├── auth/                   # OTP khách hàng, đăng nhập nhân sự, /me
│   │   ├── blacklist/              # Quản lý Blacklist & mở khóa đặc cách
│   │   ├── booking/                # Đặt lịch, khung giờ trống, xuất .ics
│   │   ├── care/                   # Phân hệ CSKH tự động hóa, đánh giá, khiếu nại, báo cáo
│   │   ├── common/                 # ApiResponse envelope, GlobalExceptionHandler
│   │   ├── config/                 # OpenAPI, Security, Scheduling, CORS
│   │   ├── entity/                 # JPA Entities ánh xạ schema PostgreSQL
│   │   ├── patient/                # Hồ sơ bệnh nhân, Customer 360°, mã hóa AES-256-GCM
│   │   ├── repository/             # Spring Data JPA Repositories
│   │   ├── schedule/               # Ca làm việc, đơn nghỉ phép & xung đột lịch
│   │   ├── scheduler/              # HoldExpirationJob (quét lịch hết hạn giữ chỗ)
│   │   ├── security/               # JWT Filter, OTP Rate Limit, RBAC, SecurityBootstrap
│   │   └── treatment/              # Hoàn tất điều trị (UC-14) & sự kiện kích hoạt CSKH
│   ├── src/main/resources/
│   │   ├── application.yml         # Cấu hình mặc định (Local Dev)
│   │   └── application-prod.yml    # Cấu hình Production / Cloud Deploy
│   ├── src/test/                   # Bộ kiểm thử đơn vị & tích hợp (JUnit 5 / MockMvc)
│   ├── Dockerfile                  # Multi-stage Docker build cho Render/Cloud
│   ├── docker-entrypoint.sh        # Tự phân tích DATABASE_URL & cấu hình JVM
│   └── pom.xml
├── frontend/                       # SPA Frontend (Vanilla JS ES Modules, không build step)
│   ├── index.html
│   ├── env.js                      # Cấu hình runtime (sinh tự động khi deploy Vercel)
│   ├── vercel.json                 # Rewrite /feedback/:token & build script
│   ├── scripts/build-env.mjs       # Inject API_BASE_URL cho Vercel
│   ├── assets/
│   │   ├── css/app.css             # Design tokens & layout
│   │   └── js/
│   │       ├── app.js              # Router, RBAC Route Guard, 401 Re-auth Modal
│   │       ├── api/                # Adapter Mock API & Live API
│   │       ├── core/               # HTTP client, session, mock data, UI components
│   │       └── screens/            # 26 màn hình (k1..k9, l1..l6, b1..b2, q1..q5, ...)
│   └── shots/                      # Ảnh chụp giao diện minh họa
├── db/                             # SQL Schema, dữ liệu mẫu & kiểm thử DB
│   ├── 00_create_database.sql      # Tạo database dental_clinic
│   ├── 01_schema.sql               # Schema chuẩn + constraint btree_gist
│   ├── 02_sample_data.sql          # Dữ liệu mẫu (nhân sự, dịch vụ, khách hàng, ca khám)
│   ├── 03_tests.sql                # Script test ràng buộc dữ liệu PostgreSQL
│   ├── 04_verify_schema.sql        # Kiểm tra tính toàn vẹn schema
│   ├── 05_cskh_patch.sql           # Migration phân hệ CSKH tự động hóa
│   ├── 06_security_91_patch.sql    # Migration phân hệ bảo mật 9.1
│   └── deploy_neon_init.sql        # Script gộp 1 lần cho Neon / cài đặt mới nhanh
├── docs/                           # Tài liệu kỹ thuật chuyên sâu
│   ├── CSKH_AUTOMATION.md          # Thiết kế chi tiết phân hệ CSKH tự động hóa
│   ├── DEPLOY_GUIDE.md             # Hướng dẫn deploy miễn phí (Neon + Render + Vercel)
│   └── application-cskh.example.yml
├── render.yaml                     # Render Blueprint (deploy Backend 1 chạm)
└── start-all.bat                   # Script khởi động nhanh cả Backend & Frontend trên Windows
```

---

## 🚀 Hướng dẫn cài đặt & chạy cục bộ

### 1. Yêu cầu môi trường
- **Java JDK 21+** (tương thích JDK 24)
- **PostgreSQL 16+** (khuyến nghị PostgreSQL 16/17/18)
- **Python 3** hoặc **Node.js 18+** (để chạy static HTTP server cho Frontend)

### 2. Clone dự án
```bash
git clone https://github.com/Shisui-284/dental-clinic.git
cd dental-clinic
```

### 3. Khởi tạo Cơ sở dữ liệu PostgreSQL
Tạo database `dental_clinic` (chạy `db/00_create_database.sql` hoặc tạo thủ công trong pgAdmin/psql), sau đó nạp schema & dữ liệu mẫu theo một trong hai cách:

- **Cách 1 — Nhanh nhất (khuyên dùng)**: Chạy duy nhất file gộp [`db/deploy_neon_init.sql`](db/deploy_neon_init.sql) trên database `dental_clinic` *(tự động nạp đủ schema, dữ liệu mẫu, patch CSKH, patch bảo mật và sinh ca làm việc cho 30 ngày tới để màn K4 luôn có giờ trống)*.
- **Cách 2 — Chạy từng bước tuần tự**:
  ```bash
  psql -U postgres -d dental_clinic -f db/01_schema.sql
  psql -U postgres -d dental_clinic -f db/02_sample_data.sql
  psql -U postgres -d dental_clinic -f db/05_cskh_patch.sql
  psql -U postgres -d dental_clinic -f db/06_security_91_patch.sql
  ```

> **Lưu ý cấu hình DB mặc định**: Backend kết nối tới `jdbc:postgresql://localhost:5432/dental_clinic?currentSchema=public` với `postgres` / `123456`. Bạn có thể ghi đè bằng các biến môi trường `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`.

### 4. Chạy ứng dụng

#### Cách A — Khởi động 1 chạm trên Windows
Chạy trực tiếp file [`start-all.bat`](start-all.bat) ở thư mục gốc để mở đồng thời Backend (`8080`), Frontend (`5173`) và trình duyệt ở chế độ Live API.

#### Cách B — Chạy thủ công từng thành phần

**Khởi động Backend (cổng `8080`):**
```bash
cd backend
# Windows
mvnw.cmd spring-boot:run
# hoặc build & chạy JAR
mvnw.cmd package -DskipTests
java -jar target/dental-backend-0.1.0-SNAPSHOT.jar
```

**Khởi động Frontend (cổng `5173`):**
*(Cần chạy qua static server vì Frontend sử dụng ES Modules & `fetch`)*
```bash
cd frontend
python -m http.server 5173
# hoặc dùng Node.js:
npm start
```

### 5. Truy cập ứng dụng
| Cổng / Công cụ | Đường dẫn |
|---|---|
| **Cổng Khách hàng (Live API)** | `http://localhost:5173/?mode=live&api=http://localhost:8080#/k1` |
| **Cổng Nhân sự (Live API)** | `http://localhost:5173/?mode=live&api=http://localhost:8080#/login` |
| **Frontend chạy thử không cần Backend (Mock API)** | `http://localhost:5173/#/k1` *(bấm nút `Mock API / Live API` ở góc dưới phải để chuyển đổi)* |
| **Swagger UI (OpenAPI 3)** | `http://localhost:8080/swagger-ui.html` |
| **Health Check** | `http://localhost:8080/api/v1/public/health` |

---

## 🔑 Tài khoản thử nghiệm

### Cổng Nhân sự (`#/login`)
| Vai trò | Tên đăng nhập | Mật khẩu (Live API) | Mật khẩu (Mock API) |
|---|---|---|---|
| **Quản lý (`MANAGER`)** | `quanly01` | `123456` | `demo1234` |
| **Lễ tân (`RECEPTIONIST`)** | `letan01`, `letan02` | `123456` | `demo1234` |
| **Bác sĩ (`DOCTOR`)** | `bacsi01`, `bacsi02`, `bacsi03` | `123456` | `demo1234` |

### Cổng Khách hàng (`#/k1`)
- **Khách hàng cũ**: `0900000001` *(hoặc bất kỳ SĐT 10 chữ số hợp lệ nào để đăng ký mới)*.
- **SĐT bị khóa Blacklist (test chặn đặt lịch online)**: `0900000003`.
- **OTP thử nghiệm**: Khi `OTP_PROTOTYPE_EXPOSE=true` (mặc định ở môi trường dev/demo), API `POST /api/v1/auth/otp/request` trả kèm mã `prototypeOtp` và màn hình `K5` hiển thị sẵn nút **Điền mã demo**.

---

## ⚙️ Biến môi trường chính

| Biến môi trường | Mặc định (Dev) | Mô tả |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | *(mặc định dev)* | Đặt `prod` khi triển khai Production/Cloud |
| `DATABASE_URL` *(Docker)* | — | Chuỗi `postgresql://...` (tự tách thành `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`) |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | `localhost:5432/dental_clinic` | Thông tin kết nối PostgreSQL JDBC |
| `JWT_SECRET` | *(dev key)* | Khóa bí mật ký JWT HS256 (bắt buộc ≥ 256-bit / 32 ký tự ở `prod`) |
| `MEDICAL_AES_KEY` | *(dev key)* | Khóa bí mật AES-256-GCM mã hóa `patient_profile.medical_history` |
| `ALLOWED_ORIGINS` | `http://localhost:5173,...` | Danh sách origin được phép gọi CORS (phân tách bằng dấu phẩy) |
| `CARE_FEEDBACK_BASE_URL` | `http://localhost:5173/feedback` | URL gốc để sinh đường dẫn đánh giá công khai K9 |
| `OTP_PROTOTYPE_EXPOSE` | `true` (dev) / `false` (prod) | Hiển thị mã OTP trong JSON phản hồi để demo/kiểm thử |
| `MIGRATE_PLACEHOLDER_PASSWORDS` | `true` (dev) / `false` (prod) | Tự động băm BCrypt mật khẩu `123456` cho 6 tài khoản mẫu khi khởi động |
| `SWAGGER_ENABLED` | `true` (dev) / `false` (prod) | Bật/tắt Swagger UI & OpenAPI docs |
| `ZALO_ENABLED`, `ZALO_ACCESS_TOKEN` | `false` | Bật gửi tin Zalo ZNS thật (mặc định chuyển sang Mock SMS) |
| `API_BASE_URL` *(Frontend / Vercel)* | — | URL gốc của Backend API (VD: `https://chia-dental-backend.onrender.com`) |

---

## 🧪 Kiểm thử

### Backend (JUnit 5 & Integration Tests)
```bash
cd backend
mvnw.cmd test
```
Các bộ test chính trong `backend/src/test/`:
- `DentalPrototypeApiTests`, `BookingPart1ApiTests`, `BookingPart2And3ApiTests`, `Booking71CompletionTests` — Kiểm thử luồng đặt lịch, chống trùng lịch, giữ chỗ, lịch nghỉ, đổi/hủy lịch.
- `Care81CompletionTests`, `SymptomDetectorTest`, `WorkingTimeCalculatorTest` — Kiểm thử phân hệ CSKH tự động, tính SLA giờ làm việc, phát hiện từ khóa triệu chứng cảnh báo đỏ.
- `Security91Tests` — Kiểm thử JWT, RBAC, mã hóa AES-256-GCM tiền sử bệnh và OTP rate-limiting.

### Database Verification
```bash
psql -U postgres -d dental_clinic -f db/03_tests.sql
psql -U postgres -d dental_clinic -f db/04_verify_schema.sql
```

---

## ☁️ Triển khai Cloud (Neon + Render + Vercel)

Dự án đã được cấu hình sẵn để triển khai hoàn toàn miễn phí trên 3 nền tảng:

1. **Database — [Neon](https://neon.tech)**: Tạo project PostgreSQL (khuyến nghị region Singapore `ap-southeast-1`) và chạy file [`db/deploy_neon_init.sql`](db/deploy_neon_init.sql).
2. **Backend — [Render](https://render.com)**: Tạo **Blueprint** trỏ tới repo này (Render tự đọc [`render.yaml`](render.yaml) và build từ [`backend/Dockerfile`](backend/Dockerfile)), dán `DATABASE_URL` từ Neon.
3. **Frontend — [Vercel](https://vercel.com)**: Import repo, đặt **Root Directory** là `frontend`, thêm biến môi trường `API_BASE_URL` trỏ về URL Backend trên Render rồi Deploy.

👉 Xem hướng dẫn từng bước chi tiết và cách xử lý lỗi tại: **[docs/DEPLOY_GUIDE.md](docs/DEPLOY_GUIDE.md)**.

---

## 📚 Tài liệu tham khảo trong Repository

- 📘 [docs/DEPLOY_GUIDE.md](docs/DEPLOY_GUIDE.md) — Hướng dẫn triển khai Web miễn phí trên Neon, Render & Vercel.
- 📗 [docs/CSKH_AUTOMATION.md](docs/CSKH_AUTOMATION.md) — Kiến trúc, scheduler, API và quy tắc nghiệp vụ phân hệ CSKH tự động hóa.
- 📙 [backend/README.md](backend/README.md) — Ghi chú kỹ thuật thư mục Backend.
- 📕 [frontend/README.md](frontend/README.md) — Ghi chú kỹ thuật thư mục Frontend & LiveAdapter.

---

<div align="center">
  <sub>Phát triển bởi <b>Nhóm 16</b> — Dự án Hệ thống Đặt lịch hẹn & Chăm sóc Khách hàng Nha khoa CHIA</sub>
</div>
