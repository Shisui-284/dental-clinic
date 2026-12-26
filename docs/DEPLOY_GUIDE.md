# Hướng dẫn Deploy Web — CHIA Dental Clinic (Miễn phí 100%)

Kiến trúc triển khai (không cần thẻ tín dụng, phù hợp demo & bảo vệ đồ án):

```text
Người dùng ──▶ Vercel (Frontend tĩnh: HTML/CSS/JS)
                   │  HTTPS REST API + JWT
                   ▼
               Render (Backend: Spring Boot 3.4.5 / Java 21 / Docker)
                   │  JDBC SSL (HikariCP)
                   ▼
               Neon (PostgreSQL Serverless + btree_gist)
```

---

## Những gì đã được cấu hình sẵn trong code

| Thành phần | File đã chuẩn bị | Tác dụng |
|---|---|---|
| **Database** | `db/deploy_neon_init.sql` | Gộp đủ 4 script (`01_schema`, `02_sample_data`, `05_cskh_patch`, `06_security_91_patch`) + tự tạo ca làm việc cho 3 bác sĩ (T2–T7, 08:00–17:00) trong **30 ngày tới** để màn K4 luôn có giờ trống. |
| **Backend** | `backend/Dockerfile`, `backend/docker-entrypoint.sh`, `backend/.dockerignore` | Multi-stage Docker build (Maven + JRE 21 Alpine), giới hạn heap vừa RAM 512MB của Render Free, ép múi giờ `Asia/Ho_Chi_Minh`, tự tách chuỗi `DATABASE_URL` của Neon thành `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` và tự đổi `channel_binding=` → `channelBinding=`. |
| **Backend Config** | `backend/src/main/resources/application.yml`, `application-prod.yml`, `PublicController.java` | Nhận biến `PORT` động, tối ưu HikariCP cho Neon, thêm endpoint nhẹ `GET /api/v1/public/health`, hỗ trợ bật chế độ Demo (`MIGRATE_PLACEHOLDER_PASSWORDS=true`, `OTP_PROTOTYPE_EXPOSE=true`, `SWAGGER_ENABLED=true`). |
| **Render** | `render.yaml` | Blueprint deploy 1 chạm cho Render (Region Singapore, tự sinh `JWT_SECRET` và `MEDICAL_AES_KEY` ngẫu nhiên 256-bit). |
| **Frontend** | `frontend/vercel.json`, `frontend/env.js`, `frontend/scripts/build-env.mjs`, `frontend/assets/js/config.js`, `http.js`, `app.js`, `index.html` | Tự động chuyển sang `Live API` khi deploy lên Vercel (đọc biến `API_BASE_URL`), tăng timeout lên 65 giây + tự ping đánh thức Render Free khi mở trang, và tự chuyển hướng link đánh giá `/feedback/<token>` → `#/k9?token=<token>`. |

---

## Bước 1 — Push code cấu hình deploy lên GitHub

Mở terminal tại thư mục gốc `dental-clinic` và chỉ add các file code/cấu hình (tránh push các file báo cáo `.docx`/`.pdf` nặng nếu không cần):

```powershell
git add .gitignore render.yaml db/deploy_neon_init.sql backend/Dockerfile backend/docker-entrypoint.sh backend/.dockerignore backend/src/main/resources/application.yml backend/src/main/resources/application-prod.yml backend/src/main/java/com/chia/dental/booking/PublicController.java frontend/env.js frontend/vercel.json frontend/scripts/build-env.mjs frontend/index.html frontend/assets/js/config.js frontend/assets/js/core/http.js frontend/assets/js/app.js docs/DEPLOY_GUIDE.md
git commit -m "chore: add deployment config for Neon, Render, and Vercel"
git push origin main
```

---

## Bước 2 — Tạo Database PostgreSQL miễn phí trên Neon (~3 phút)

1. Truy cập **https://neon.tech** → chọn **Sign up / Log in with GitHub**.
2. Nhấn **Create Project**:
   - **Project name**: `chia-dental`
   - **Postgres version**: `16` hoặc `17`
   - **Cloud provider & Region**: chọn **AWS — Asia Pacific (Singapore) `ap-southeast-1`** (gần Việt Nam nhất).
   - Nhấn **Create project**.
3. **Nạp schema & dữ liệu mẫu**:
   - Ở menu bên trái, chọn **SQL Editor**.
   - Mở file `db/deploy_neon_init.sql` trong VS Code → chọn tất cả (`Ctrl + A`) → copy (`Ctrl + C`) → dán vào Neon SQL Editor → nhấn **Run**.
   - Chờ vài giây, bảng kết quả ở dòng cuối hiện lên như sau là thành công:
     - `total_tables`: `26` (hoặc lớn hơn)
     - `total_staff`: `6`
     - `active_services`: `8`
     - `upcoming_shifts`: `> 0`
4. **Lấy chuỗi kết nối (`DATABASE_URL`)**:
   - Quay lại mục **Dashboard** → nhấn nút **Connect**.
   - **Tắt (bỏ tick)** mục **Connection pooling** để lấy **Direct connection** (ổn định 100% với Spring Data JPA / Hibernate).
   - Nhấn **Copy snippet** (chỉ cần phần `postgresql://neondb_owner:...@ep-...neon.tech/neondb?sslmode=require...`, kể cả nếu lỡ copy kèm chữ `psql '...'` thì container vẫn tự lọc được).

---

## Bước 3 — Deploy Backend lên Render miễn phí (~5 phút)

1. Truy cập **https://render.com** → đăng nhập bằng tài khoản **GitHub** (cấp quyền truy cập repo `Shisui-284/dental-clinic`).
2. **Cách 1 — Nhanh nhất bằng Blueprint (Khuyên dùng)**:
   - Nhấn **New +** (góc trên phải) → chọn **Blueprint**.
   - Chọn repo **`Shisui-284/dental-clinic`** (nhánh `main`).
   - Render sẽ tự động nhận diện file `render.yaml` và hiện form nhập biến còn thiếu:
     - **`DATABASE_URL`**: dán chuỗi kết nối Neon vừa copy ở Bước 2.
   - Nhấn **Apply** → chờ Render build Docker (~3–5 phút cho lần đầu).

   <details>
   <summary><b>Cách 2 — Tạo Web Service thủ công (nếu không dùng Blueprint)</b></summary>

   - Nhấn **New +** → **Web Service** → chọn repo `Shisui-284/dental-clinic`.
   - Cấu hình:
     - **Name**: `chia-dental-backend`
     - **Region**: `Singapore`
     - **Branch**: `main`
     - **Root Directory**: `backend`
     - **Language / Runtime**: `Docker`
     - **Instance Type**: `Free`
     - **Health Check Path** (trong *Advanced*): `/api/v1/public/health`
   - Thêm các **Environment Variables**:

   | Key | Value |
   |---|---|
   | `SPRING_PROFILES_ACTIVE` | `prod` |
   | `DATABASE_URL` | *(chuỗi kết nối Neon ở Bước 2)* |
   | `JWT_SECRET` | *(chuỗi bí mật ngẫu nhiên tối thiểu 32 ký tự)* |
   | `MEDICAL_AES_KEY` | *(chuỗi bí mật ngẫu nhiên tối thiểu 32 ký tự)* |
   | `ALLOWED_ORIGINS` | `https://*.vercel.app,http://localhost:5173` |
   | `CARE_FEEDBACK_BASE_URL` | `https://chia-dental.vercel.app/feedback` |
   | `MIGRATE_PLACEHOLDER_PASSWORDS` | `true` |
   | `OTP_PROTOTYPE_EXPOSE` | `true` |
   | `SWAGGER_ENABLED` | `true` |

   </details>

3. Khi trạng thái chuyển sang **Live** (màu xanh):
   - Copy URL Backend ở đầu trang (ví dụ: `https://chia-dental-backend.onrender.com`).
   - Mở thử 2 link sau để xác nhận:
     - Health check: `https://<ten-render>.onrender.com/api/v1/public/health` → trả JSON `"status": "UP"`.
     - Swagger UI: `https://<ten-render>.onrender.com/swagger-ui.html`.

---

## Bước 4 — Deploy Frontend lên Vercel miễn phí (~2 phút)

1. Truy cập **https://vercel.com** → đăng nhập bằng **GitHub**.
2. Nhấn **Add New…** → **Project** → chọn **Import** repo `Shisui-284/dental-clinic`.
3. Cấu hình trên màn hình Import:
   - **Project Name**: ví dụ `chia-dental`
   - **Framework Preset**: `Other`
   - **Root Directory**: nhấn nút **Edit** → chọn thư mục **`frontend`** → nhấn **Continue** *(bắt buộc chọn đúng `frontend`)*.
   - Mở mục **Environment Variables** → thêm 1 biến:
     - **Key**: `API_BASE_URL`
     - **Value**: `https://<ten-render>.onrender.com` *(URL Backend ở Bước 3, **không** có dấu `/` ở cuối)*
4. Nhấn **Deploy** → chờ ~20 giây là xong! Copy URL Frontend (ví dụ: `https://chia-dental.vercel.app`).

---

## Bước 5 — Khóa CORS & Cập nhật link đánh giá trên Render (~1 phút)

1. Quay lại Render → chọn service `chia-dental-backend` → vào tab **Environment**.
2. Cập nhật 2 biến sau theo đúng domain Vercel thật của bạn:
   - `ALLOWED_ORIGINS` = `https://<ten-vercel>.vercel.app,http://localhost:5173`
   - `CARE_FEEDBACK_BASE_URL` = `https://<ten-vercel>.vercel.app/feedback`
3. Nhấn **Save Changes** (Render sẽ tự khởi động lại trong ~1 phút).

---

## Bước 6 — Kiểm thử nghiệm thu sau khi deploy

1. **Mở trang web** `https://<ten-vercel>.vercel.app`:
   - Kiểm tra nút nhỏ ở góc dưới phải đang hiện **`Live API`** (nếu đang hiện `Mock API`, bấm vào nút đó kiểm tra lại hoặc xóa cache trình duyệt rồi tải lại).
2. **Test Cổng Khách hàng (`#/k1`)**:
   - Nhập SĐT mẫu `0900000001` (khách cũ) hoặc một SĐT mới bất kỳ (VD `0988123456`).
   - Chọn dịch vụ → màn K4 sẽ hiển thị sẵn khung giờ trống cho 14 ngày tới.
   - Tới màn K5 (OTP): mã OTP 6 số thử nghiệm sẽ hiển thị sẵn ngay trên giao diện để bạn nhập và tạo lịch thành công.
   - Thử SĐT bị Blacklist `0900000003` ở K1 để xác nhận chặn đặt lịch online đúng nghiệp vụ.
3. **Test Cổng Nhân sự (`#/login`)** — mật khẩu chung của tất cả tài khoản mẫu là **`123456`**:
   - **Quản lý**: `quanly01` / `123456`
   - **Lễ tân**: `letan01` / `123456` (hoặc `letan02`)
   - **Bác sĩ**: `bacsi01` / `123456` (hoặc `bacsi02`, `bacsi03`)
4. **Test link đánh giá công khai K9**:
   - Truy cập `https://<ten-vercel>.vercel.app/feedback/DEMO` → tự chuyển hướng sang `#/k9?token=DEMO`.

---

## Mẹo quan trọng khi Demo / Bảo vệ đồ án

- **Tránh chờ Cold Start lúc đang thuyết trình**: Render Free sẽ tạm ngủ sau **15 phút** không có truy cập (lần mở đầu tiên sau khi ngủ mất ~30–50 giây để Java khởi động lại).
  - Trước giờ bảo vệ 2–3 phút, chỉ cần mở sẵn web hoặc mở `https://<ten-render>.onrender.com/api/v1/public/health` để Backend thức sẵn.
  - Nếu muốn giữ Backend thức liên tục trong ngày bảo vệ, bạn có thể tạo 1 monitor miễn phí trên **https://uptimerobot.com** ping `https://<ten-render>.onrender.com/api/v1/public/health` mỗi 10 phút. Vì endpoint `/health` **không truy vấn database**, Neon PostgreSQL vẫn tự ngủ bình thường khi rảnh và không tốn hạn mức CU-hours!

---

## Xử lý nhanh các lỗi thường gặp

| Triệu chứng | Nguyên nhân & Cách sửa |
|---|---|
| Render build thành công nhưng crash lúc khởi động với lỗi `Schema-validation: missing table` | Chưa chạy `db/deploy_neon_init.sql` trên Neon, hoặc chạy nhầm database khác. Chạy lại Bước 2 trên đúng database trong `DATABASE_URL`. |
| Đăng nhập `letan01` / `123456` báo sai mật khẩu | Kiểm tra trên Render đã đặt `MIGRATE_PLACEHOLDER_PASSWORDS=true` chưa. Nếu vừa bật xong, restart service 1 lần để `SecurityBootstrap` tự băm BCrypt cho 6 tài khoản mẫu. |
| Frontend báo lỗi CORS khi gọi API | Kiểm tra `ALLOWED_ORIGINS` trên Render có khớp **chính xác** URL Vercel (`https://...`, không có dấu `/` ở cuối) hay không. |
| Màn K4 không hiện khung giờ trống | Kiểm tra bảng `doctor_schedule` có ca trong 14 ngày tới chưa. Có thể chạy lại riêng phần cuối (Mục 5) trong `db/deploy_neon_init.sql` trên Neon SQL Editor bất kỳ lúc nào. |
| Lần bấm đầu tiên quay lâu (~40 giây) | Render Free vừa ngủ dậy (cold start). Frontend đã được nâng timeout lên 65 giây nên cứ chờ thêm chút là tự qua, các thao tác tiếp theo sẽ rất nhanh. |

