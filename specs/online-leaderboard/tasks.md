# Kế hoạch Công việc (Tasks) — Bảng xếp hạng Online (3 Tuần · 5 Học sinh)

- **Quy mô nhóm:** 5 học sinh khối 11–12.
- **Thời gian:** 3 tuần (mỗi task được chia nhỏ để **hoàn thành gọn trong 1 buổi học/làm việc ~2–3 giờ**).
- **Vai trò gợi ý trong nhóm:**
  - **TV1 (Nhóm trưởng & DB):** Thiết lập Firebase/Supabase, bảng dữ liệu, Security Rules/RLS.
  - **TV2 (Logic Thời gian & API Client):** Viết hàm kết nối SDK, tính `dayKey`/`weekKey`, gửi & tải điểm.
  - **TV3 (Tích hợp Lưu điểm trong Game):** Gắn vào luồng Game Over (chế độ Cơ bản), chống lưu trùng & lưu tạm khi mất mạng.
  - **TV4 (UI Bảng xếp hạng):** Tab Ngày/Tuần, cột Thời gian, thanh phân trang, trạng thái Đang tải/Lỗi.
  - **TV5 (Kiểm thử & Triển khai):** Viết checklist test, kiểm tra đa thiết bị, mạng yếu và deploy.

---

## Tuần 1: Chuẩn bị Database, Quy tắc bảo mật & Kết nối cơ bản

- [ ] **T1.1 — Tạo project Firebase/Supabase và thiết lập biến môi trường** *(1 buổi · TV1)*
  - Tạo project mới trên Supabase hoặc Firebase Console (gói miễn phí).
  - Tạo file `.env.example` chứa tên biến cấu hình công khai (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` hoặc config Firebase) và kiểm tra `.gitignore` bỏ qua `.env`.
  - **Hoàn thành khi:** Mở được trang quản trị project và đồng bộ file `.env.example` vào repo nhóm.

- [ ] **T1.2 — Tạo bảng / collection `leaderboard_scores` và Index** *(1 buổi · TV1)*
  - Tạo đầy đủ các cột/trường theo `design.md`: `name`, `score`, `level`, `lines`, `mode` (mặc định `'classic'`), `day_key`, `week_key`, `created_at`.
  - Tạo index sắp xếp theo `(day_key, score DESC)` và `(week_key, score DESC)`.
  - **Hoàn thành khi:** Thêm thử 2 bản ghi mẫu bằng tay trên Console và truy vấn sắp xếp giảm dần theo `score` thành công.

- [ ] **T1.3 — Thiết lập Security Rules / RLS chặn dữ liệu sai lệch** *(1 buổi · TV1)*
  - Viết Policy/Rules chỉ cho phép `SELECT` và `INSERT` khi `score > 0`, `score <= 10000000`, `name` dài 1–14 ký tự; chặn `UPDATE` và `DELETE`.
  - Thử gửi 1 request sửa điểm hoặc điểm âm từ trình duyệt để kiểm chứng bị từ chối.
  - **Hoàn thành khi:** Rules/RLS đã bật và chặn thành công cả 2 trường hợp: điểm âm và cố tình xóa bản ghi.

- [ ] **T1.4 — Cài đặt SDK và hàm khởi tạo kết nối trên frontend** *(1 buổi · TV2)*
  - Cài đặt `@supabase/supabase-js` hoặc `firebase` vào `package.json`.
  - Tạo module nhỏ kết nối đọc từ biến môi trường, có kiểm tra lỗi thiếu cấu hình để không làm sập game khi chạy offline.
  - **Hoàn thành khi:** Chạy `npm run build` không lỗi và log kết nối thành công trong DevTools Console.

---

## Tuần 2: Tích hợp Lưu điểm, Lọc Ngày/Tuần & Giao diện Phân trang

- [ ] **T2.1 — Viết hàm chuẩn hóa thời gian Việt Nam (`dayKey`, `weekKey`)** *(1 buổi · TV2)*
  - Viết hàm `getVietnamTimeKeys()` trả về `dayKey` (`YYYY-MM-DD`) và `weekKey` (`YYYY-Www`) theo múi giờ `Asia/Ho_Chi_Minh`.
  - Viết hàm định dạng thời gian hiển thị `HH:mm · dd/MM/yyyy` từ `created_at`.
  - **Hoàn thành khi:** Kiểm tra với các mốc giờ cuối ngày (23:55) và đầu tuần (Thứ Hai 00:05) ra đúng `dayKey` và `weekKey`.

- [ ] **T2.2 — Viết hàm gửi điểm lên Online Database (`submitOnlineScore`)** *(1 buổi · TV2)*
  - Xây dựng hàm `submitOnlineScore(entry)` gửi dữ liệu lên Firebase/Supabase, trả về `{ ok, data, error }`.
  - Kiểm tra cắt gọn tên tối đa 14 ký tự và từ chối điểm `<= 0`.
  - **Hoàn thành khi:** Gọi thử hàm từ console lưu được 1 bản ghi thật lên database với đúng `dayKey`, `weekKey`.

- [ ] **T2.3 — Gắn `submitOnlineScore` vào Game Over của chế độ Cơ bản** *(1 buổi · TV3)*
  - Cập nhật `savePlayerRecordIfNeeded()` trong `index.html` để chỉ gọi `submitOnlineScore` khi `game.gameMode === 'classic'`.
  - Khóa nút **Lưu** trong lúc đang gửi và giữ cờ `hasSavedThisRound` để chống lưu trùng.
  - **Hoàn thành khi:** Chơi xong 1 ván Cơ bản, bấm **Lưu** và thấy bản ghi mới trên Console của database (chế độ Đánh rồng và Multiplayer không gửi lên bảng xếp hạng).

- [ ] **T2.4 — Xử lý lưu tạm `localStorage` khi mất kết nối mạng** *(1 buổi · TV3)*
  - Khi `submitOnlineScore` thất bại do mất mạng, lưu bản ghi vào hàng đợi tạm trong `localStorage` và hiển thị thông báo tiếng Việt rõ ràng.
  - Khi người chơi mở lại game hoặc có mạng trở lại, tự động đẩy nốt bản ghi chưa đồng bộ và xóa khỏi hàng đợi để tránh trùng lặp.
  - **Hoàn thành khi:** Tắt mạng trong DevTools (`Offline`), bấm Lưu -> thấy thông báo lưu tạm -> bật mạng lại và tải lại trang thấy điểm xuất hiện trên database đúng 1 lần.

- [ ] **T2.5 — Viết hàm truy vấn Top 10 bảng xếp hạng theo Ngày / Tuần / Tất cả** *(1 buổi · TV2)*
  - Xây dựng hàm `fetchOnlineLeaderboard(period)` truy vấn tối đa **Top 10** bản ghi (`limit(10)`) theo `dayKey` (Hôm nay), `weekKey` (Tuần này), hoặc toàn bộ (`Tất cả`), sắp xếp giảm dần theo `score`.
  - **Hoàn thành khi:** Đổi qua lại giữa `daily`, `weekly`, `all` trả về đúng danh sách Top 10 tương ứng từ database.

- [ ] **T2.6 — Hoàn thiện UI cột Thời gian, Tab Ngày/Tuần & Phân trang Top 10** *(1 buổi · TV4)*
  - Đảm bảo bảng `#page-leaderboard` giữ nguyên phong cách giao diện hiện tại, có đủ cột **Thời gian**, 3 tab (**Tất cả**, **Hôm nay**, **Tuần này**) và thanh phân trang 5 dòng/trang (tối đa 2 trang cho Top 10).
  - Hiển thị trạng thái **Đang tải dữ liệu...** và trạng thái **Lỗi kết nối + nút Thử lại** khi fetch thất bại.
  - **Hoàn thành khi:** Dữ liệu trả về từ `fetchOnlineLeaderboard` hiển thị đúng cột thời gian, chuyển trang mượt mà trên cả desktop và mobile.

---

## Tuần 3: Kiểm thử thực tế, Sửa lỗi & Hoàn thiện bàn giao

- [ ] **T3.1 — Kiểm thử chéo giữa 2 thiết bị / trình duyệt khác nhau** *(1 buổi · TV5 & TV4)*
  - Chơi và lưu điểm trên máy tính (Chrome), sau đó mở trang Bảng xếp hạng trên điện thoại hoặc trình duyệt khác.
  - Kiểm tra điểm vừa lưu hiện lên ở cả tab **Hôm nay** và **Tuần này** kèm đúng thời gian.
  - **Hoàn thành khi:** Không cần tải lại trang nhiều lần, cả 2 thiết bị nhìn thấy cùng thứ hạng và thời gian đồng bộ.

- [ ] **T3.2 — Kiểm thử tình huống biên: chuyển ngày, chuyển tuần, spam nút Lưu** *(1 buổi · TV5 & TV3)*
  - Tạo dữ liệu test với `dayKey` hôm qua và `weekKey` tuần trước trực tiếp trên DB để kiểm tra tab **Hôm nay** không bị lẫn điểm hôm qua, tab **Tuần này** không bị lẫn điểm tuần trước.
  - Bấm nhanh liên tiếp vào nút **Lưu** và kiểm tra bảng chỉ ghi 1 dòng.
  - **Hoàn thành khi:** Toàn bộ 3 ca kiểm thử biên đều đạt, không phát sinh lỗi đỏ trong DevTools Console.

- [ ] **T3.3 — Kiểm thử mất mạng, dữ liệu rỗng và responsive mobile** *(1 buổi · TV5 & TV4)*
  - Chuyển chế độ Offline trong DevTools khi đang mở Bảng xếp hạng để kiểm tra thông báo lỗi + nút **Thử lại**.
  - Kiểm tra giao diện bảng trên màn hình 375px (cuộn ngang bảng gọn, các nút tab và phân trang đủ lớn để bấm).
  - **Hoàn thành khi:** Không vỡ bố cục trên màn hình 375px và 1440px; thông báo lỗi hiển thị đúng tiếng Việt.

- [ ] **T3.4 — Dọn dẹp code, kiểm tra build và triển khai bản hoàn chỉnh** *(1 buổi · TV1 & TV5)*
  - Rà soát toàn bộ repo đảm bảo không lộ khóa bí mật trong code commit.
  - Chạy `npm run build` và `npm run lint` kiểm tra sạch lỗi, sau đó deploy và test lại trên URL trực tuyến.
  - **Hoàn thành khi:** Website chạy ổn định trên URL public, lưu điểm và xem bảng xếp hạng Ngày/Tuần nhiều trang hoạt động bình thường.
