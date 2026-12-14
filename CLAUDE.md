# Chie Hub (Web_JP): ghi chú bàn giao

Đọc file này trước khi làm tiếp. Viết ngày 2026-12-14, khi đóng project cũ trên Claude.

## Dự án
- Web luyện đề tiếng Nhật, tên hiển thị **Chie Hub** (logo `public/ChieHub.png`, ảnh gốc `assets/ChieHub.png`).
- Chủ dự án viết tiếng Việt. Trả lời bằng tiếng Việt, câu đầy đủ, dễ hiểu.
- Thư mục trên máy chủ dự án: `C:\Users\Admin\Desktop\Web_JP`.

## Định hướng đã chốt
- Không làm AI chấm bài, không làm thanh toán. App di động để sau.
- Chỉ đăng nhập bằng email + mật khẩu (đã bỏ Google, đừng thêm lại).
- Không Docker, không VPS, chỉ dùng nền tảng miễn phí.

## Kỹ thuật
- Node 22, Express 5, giao diện JS thuần (không build).
  - Thứ tự nạp script: `public/app.js` → `admin.js` → `jp.js` → `help.js`. Các file dùng chung phạm vi toàn cục, nên tránh trùng tên.
- CSDL Postgres:
  - `lib/db.js` dùng `pg` khi có `DATABASE_URL`, nếu không thì dùng PGlite nhúng (khi chạy thử trên máy).
  - Danh sách lệnh SCHEMA chạy lại toàn bộ mỗi khi bị sửa.
- File audio/ảnh lưu trên Supabase Storage (`lib/storage.js`). Audio được nén trên trình duyệt thành MP3 48 kbps.
- Kiểm thử: `npm test` (test/smoke.js, 352 test). Thêm test cho tính năng mới.
- Hướng dẫn trong web nằm ở `public/help.js`. Đổi tính năng nào thì cập nhật hướng dẫn tương ứng.
- Tài liệu chi tiết: thư mục `docs/` (01 đến 11).

## Deploy
- Web thật: https://web-jp-pe86.onrender.com (Render free) với DB + Storage trên Supabase. Cấu hình Vercel có sẵn nhưng không dùng.
- Đưa thay đổi lên web: chạy `update.bat` trên máy (npm install, npm test, git commit, git push). Render tự deploy lại.
- Biến môi trường đặt trên Render (xem `.env.example`):
  - `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET`, `APP_SECRET`
  - `SEED_ON_EMPTY`, `SEED_PASSWORD`
  - `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`
  - `BREVO_API_KEY`, `MAIL_FROM`, `MAIL_FROM_NAME`, `APP_URL`, `DB_PING_DAYS`
- **Không** ghi giá trị khóa bí mật vào mã nguồn, chat hay GitHub. Không đưa `.env` lên GitHub.
- Giữ web không ngủ: dịch vụ ngoài (UptimeRobot / cron-job.org) gọi `/api/health` mỗi 10 phút. Máy chủ chỉ chạm DB mỗi 6 ngày.

## Tính năng chính
- **Vai trò:**
  - learner, teacher, editor, reviewer, admin.
  - Một tài khoản quản trị cao nhất ẩn, tạo từ `SUPER_ADMIN_*` (`lib/super.js`). Admin khác không thấy và không sửa được tài khoản này.
- **Kỳ thi** (`EXAM_KINDS` trong `lib/content.js` và `public/app.js`):
  - Thi chuyên THCS (`chuyen`), Thi chuyên THPT (`chuyen_thpt`), JLPT, BJT, EJU · Tiếng Nhật (`eju`), EJU · Toán 1 (`eju_toan1`), EJU · Sogo (`eju_sogo`).
  - Học viên chọn kỳ thi khi đăng ký (`LEARNER_KINDS`), và chỉ thấy đề/câu của kỳ thi đó. Chọn EJU thì thấy cả 3 môn.
  - Thêm kỳ thi mới thì phải thêm vào cả danh sách `NOT IN` trong `lib/db.js`.
- **Ngân hàng câu hỏi:**
  - Có bộ lọc theo bộ đề, dạng bài (9 kỹ năng suy ra từ nội dung câu), dạng câu và kỳ thi.
  - Câu không thuộc đề nào hiện nhãn "Chưa thuộc bộ đề nào".
- **Nhập đề:**
  - Excel/CSV theo file mẫu, ảnh dán trong Excel được nhập theo; cột `audio_url`/`image_url` ghi tên file trong Kho.
  - PDF/Word: nhập được, nhưng chưa giữ ảnh.
- **Lớp học / giao bài / chấm tự luận. Kho audio/ảnh** hiện dung lượng đã dùng trên 1 GB.
- **Xóa:**
  - Đề chưa đăng hoặc đã gỡ thì xóa được hẳn, tùy chọn xóa luôn câu chỉ thuộc đề đó.
  - `scripts/xoa-de-va-media.js` xóa mọi đề và file trong kho, chạy qua API và phải gõ XOA để xác nhận.
- **Nhập bằng chữ viết tay** (bộ gõ của chủ dự án, `public/vendor/hwime`).

## Việc còn dở / ý tưởng chưa làm
- Đề N5 T7 2024: đáp án 24 câu nghe đang để tạm là 1, cần sửa. Nhớ ghi nguồn "JLPT MOGI / Yuuki Bùi" và không gỡ watermark ghi nguồn khỏi ảnh.
- Chưa làm:
  - Sao lưu / xuất ngân hàng câu ra Excel.
  - Dọn file thừa trong kho.
  - Giáo viên xem kết quả học viên.
  - Ôn lại câu sai.
  - Bảng thành tích.
  - Chặn một câu nằm trong nhiều đề.
  - Nhập PDF/Word giữ ảnh.
- Chủ dự án đã từ chối: tự động ghép đề từ các phần.

## Quy trình đề PDF + file nghe → Excel
- Cắt file nghe theo khoảng lặng (`ffmpeg silencedetect`, cắt kèm `-map 0:a`), đối chiếu số câu chuẩn: N5 7/6/5/6, N4 8/7/5/8, N3 6/6/3/4/9.
- Cắt hình cho câu nghe từ trang 聴解 (150 dpi).
- Ghi tên file vào `audio_url`/`image_url` trong Excel.
- Nhập thử trên server tạm trước khi giao.
- Claude không nghe được audio, nên không được đoán đáp án.
