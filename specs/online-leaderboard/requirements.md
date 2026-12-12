# Tài liệu Yêu cầu (Requirements) — Bảng xếp hạng Online (Theo Ngày & Tuần)

## 1. Bối cảnh & Mục tiêu
- **Sản phẩm:** Website game **BlockDrop Tetris** (giữ nguyên giao diện Dark Arcade hiện tại, HTML5/CSS3/JavaScript thuần + Vite/Express).
- **Đối tượng chính:** Học sinh khối 11–12 chơi BlockDrop Tetris trên trình duyệt máy tính và điện thoại.
- **Tính năng điểm nhấn:** Chuyển đổi tính năng Bảng xếp hạng từ lưu cục bộ (`localStorage`) sang **Bảng xếp hạng online** sử dụng **Firebase Firestore** hoặc **Supabase (PostgreSQL)**, hỗ trợ **xếp hạng theo Ngày và Tuần** với nhiều trang kết quả.

## 2. Phạm vi dự án (Nhóm 5 học sinh · 3 tuần)
### Trong phạm vi
1. Lưu điểm kết thúc ván chơi **chế độ Cơ bản (`classic`)** lên cơ sở dữ liệu online (Firebase Firestore hoặc Supabase) — bảng xếp hạng **chỉ nhận Top 10** điểm cao nhất.
2. Hiển thị bảng xếp hạng Top 10 online theo 2 mốc chính: **Hôm nay (Ngày)** và **Tuần này (Tuần)** (kèm **Tất cả**).
3. Hiển thị đầy đủ **thời gian lập kỷ lục** trên từng dòng và hỗ trợ **phân trang** (5 người chơi/trang, tối đa 2 trang cho Top 10).
4. Giữ nguyên giao diện, phông chữ, màu sắc, âm thanh và gameplay hiện có của BlockDrop Tetris.

### Ngoài phạm vi (Không triển khai)
- Không xây dựng hệ thống tài khoản đăng ký/đăng nhập phức tạp, hồ sơ cá nhân, kết bạn, chat, clan hay thành tích/huy hiệu.
- Không ghi nhận bảng xếp hạng cho chế độ Đánh rồng (`boss`) hay Multiplayer PvP/AI (`multiplayer`), và không tính toán phần trăm (percentile) nâng cao.
- Không thay đổi sang framework frontend khác ngoài bộ mã nguồn hiện tại.

---

## 3. Yêu cầu chức năng (Functional Requirements)

### FR-01: Lưu điểm người chơi lên cơ sở dữ liệu Online (Chỉ chế độ Cơ bản · Top 10)
- **Mô tả:** Khi học sinh kết thúc ván chơi ở **chế độ Cơ bản** (`Game Over` với `gameMode === 'classic'`) và đạt điểm `> 0`, nhập tên (tối đa 14 ký tự) và bấm **Lưu**, hệ thống gửi bản ghi điểm lên Firebase/Supabase nếu thuộc Top 10 (bảng xếp hạng chỉ ghi nhận/hiển thị tối đa **Top 10** điểm cao nhất). Các chế độ Đánh rồng và Multiplayer không gửi điểm lên bảng xếp hạng.
- **Dữ liệu lưu:** Tên hiển thị (`name`), điểm (`score`), cấp độ (`level`), số hàng (`lines`), chế độ chơi (`mode = 'classic'`), và dấu thời gian chuẩn của máy chủ (`createdAt`, `dayKey`, `weekKey`).
- **Tiêu chí chấp nhận (Acceptance Criteria):**
  1. Khi có kết nối mạng và bấm **Lưu** ở chế độ Cơ bản với điểm đủ điều kiện vào Top 10, bản ghi mới xuất hiện trên bảng xếp hạng online trong vòng ≤ 3 giây và hiển thị thông báo đã lưu thành công.
  2. Mỗi lượt chơi chỉ cho phép lưu tối đa 1 lần (`hasSavedThisRound`), bấm nút **Lưu** nhiều lần liên tiếp không tạo bản ghi trùng lặp trên database.
  3. Tên rỗng tự động điền tên mặc định (`Người chơi`); tên dài hơn 14 ký tự bị cắt gọn và làm sạch trước khi lưu.
  4. Điểm `<= 0`, chưa kết thúc ván, không phải chế độ Cơ bản (`mode !== 'classic'`), hoặc điểm thấp hơn Top 10 hiện tại thì không được ghi nhận vào Top 10.

### FR-02: Xếp hạng theo Ngày (Hôm nay)
- **Mô tả:** Người chơi chọn tab **Hôm nay** trên trang Bảng xếp hạng để xem thứ hạng các lượt chơi được ghi nhận trong ngày hiện tại (tính theo múi giờ Việt Nam `UTC+7`).
- **Tiêu chí chấp nhận (Acceptance Criteria):**
  1. Danh sách chỉ gồm các bản ghi có `dayKey` trùng với ngày hiện tại (`YYYY-MM-DD`).
  2. Các bản ghi được sắp xếp giảm dần theo `score`; nếu bằng điểm nhau thì bản ghi đạt được trước (hoặc mới hơn theo quy ước thống nhất) xếp nhất quán.
  3. Sang ngày mới (sau 00:00 `UTC+7`), tab **Hôm nay** tự động hiển thị danh sách trống hoặc chỉ các điểm mới của ngày mới mà không xóa dữ liệu lịch sử.

### FR-03: Xếp hạng theo Tuần (Tuần này)
- **Mô tả:** Người chơi chọn tab **Tuần này** để xem thứ hạng cao nhất trong tuần hiện tại (từ Thứ Hai 00:00 đến Chủ Nhật 23:59 `UTC+7`).
- **Tiêu chí chấp nhận (Acceptance Criteria):**
  1. Danh sách chỉ gồm các bản ghi có `weekKey` trùng với tuần ISO hiện tại (ví dụ `2026-W47`).
  2. Điểm vừa lưu thành công trong ngày hôm nay xuất hiện đồng thời ở cả tab **Hôm nay** và tab **Tuần này**.
  3. Khi bước sang Thứ Hai tuần mới, tab **Tuần này** tự động bắt đầu bảng xếp hạng tuần mới.

### FR-04: Hiển thị thời gian lập kỷ lục trên Bảng xếp hạng
- **Mô tả:** Mỗi dòng trên bảng xếp hạng hiển thị rõ thời điểm người chơi lập điểm (giờ:phút và ngày/tháng/năm).
- **Tiêu chí chấp nhận (Acceptance Criteria):**
  1. Bảng xếp hạng có cột **Thời gian** hiển thị theo định dạng dễ đọc `HH:mm · dd/MM/yyyy`.
  2. Dữ liệu thời gian sử dụng timestamp chuẩn của server/database, không bị sai lệch theo đồng hồ máy tính cá nhân của người chơi.

### FR-05: Hỗ trợ nhiều trang xếp hạng (Top 10 · Phân trang)
- **Mô tả:** Bảng xếp hạng chỉ nhận tối đa **10 bản ghi Top đầu** (5 bản ghi mỗi trang) và cho phép chuyển qua lại giữa các trang (Trang 1: hạng 1–5, Trang 2: hạng 6–10, nút Trước/Sau).
- **Tiêu chí chấp nhận (Acceptance Criteria):**
  1. Mỗi bảng xếp hạng (`Hôm nay`, `Tuần này`, `Tất cả`) chỉ hiển thị tối đa **10 dòng**; mỗi trang hiển thị tối đa 5 dòng với số thứ tự hạng liên tục (Trang 1: hạng 1–5, Trang 2: hạng 6–10).
  2. Nút **‹ Trước** bị vô hiệu hóa ở trang 1; nút **Sau ›** bị vô hiệu hóa ở trang cuối.
  3. Khi chuyển giữa tab **Hôm nay** và **Tuần này**, trang hiện tại tự động đặt lại về Trang 1.

### FR-06: Tương thích dữ liệu cũ & xử lý mất kết nối
- **Mô tả:** Khi mất mạng hoặc database phản hồi lỗi, game vẫn không bị đứng/treo và thông báo rõ trạng thái cho học sinh.
- **Tiêu chí chấp nhận (Acceptance Criteria):**
  1. Khi mất kết nối mạng lúc mở Bảng xếp hạng, giao diện hiển thị trạng thái thông báo lỗi kết nối thân thiện bằng tiếng Việt và nút **Thử lại** (hoặc fallback xem tạm điểm đã lưu trên máy), không làm treo nút điều hướng.
  2. Khi mất kết nối mạng lúc bấm **Lưu** điểm, hệ thống lưu tạm vào `localStorage` và thông báo chưa thể đồng bộ lên máy chủ thay vì im lặng hoặc crash.

---

## 4. Yêu cầu phi chức năng (Non-Functional Requirements)

### NFR-01: Bảo toàn giao diện & công nghệ hiện tại
- **Tiêu chí chấp nhận:** 100% bố cục trang chủ, màn hình chọn 3 chế độ, màn hình chơi game, âm thanh Web Audio và hiệu ứng sụp đổ hoạt động bình thường; giao diện bảng xếp hạng dùng đúng bảng màu `--bg-card`, `--border-color`, `--accent-cyan` và phông chữ hiện tại.

### NFR-02: Bảo mật dữ liệu cơ bản (Khối 11–12)
- **Tiêu chí chấp nhận:**
  1. Không lưu `service_role` key (Supabase) hoặc Firebase Admin private key trong code frontend (`index.html` / `src/`).
  2. Áp dụng Rules (Firestore Security Rules hoặc Supabase RLS) chỉ cho phép `SELECT` và `INSERT` hợp lệ (`score > 0`, `score <= 10000000`, `name` từ 1–14 ký tự); chặn người dùng sửa hoặc xóa điểm của người khác trực tiếp từ trình duyệt.

### NFR-03: Hiệu năng & giới hạn chi phí gói miễn phí
- **Tiêu chí chấp nhận:**
  1. Mỗi lần mở tab **Hôm nay**, **Tuần này** hoặc **Tất cả** chỉ truy vấn tối đa **10 bản ghi Top đầu** (`LIMIT 10`) bằng truy vấn có lọc `dayKey`/`weekKey` và sắp xếp giảm dần theo `score` (không tải toàn bộ bảng về trình duyệt).
  2. Thời gian tải bảng xếp hạng dưới 2 giây trên mạng Wi-Fi trường học hoặc 4G thông thường.
