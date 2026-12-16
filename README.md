# 🧱 BlockDrop Tetris

> Game xếp hình Tetris phong cách Arcade hiện đại trên nền web — mượt mà trên cả máy tính lẫn điện thoại, tích hợp đấu Boss, Multiplayer 1v1 thời gian thực, đấu AI, tự quay Highlight và bảng xếp hạng trực tuyến.

- **🌐 Ứng dụng trực tuyến (Vercel):** [https://tetris-dragonbydo-31g6law9y-tetrisers.vercel.app/](https://tetris-dragonbydo-31g6law9y-tetrisers.vercel.app/)
- **📄 Tài liệu đặc tả (Spec):** [Google Drive — Thư mục Spec dự án](https://drive.google.com/drive/u/2/folders/1d11brfJ-ZkcpwaRB463hwpUuc7x-VrQs)

---

## 1. Website là gì?

**BlockDrop Tetris** là một ứng dụng web trò chơi giải trí trực tuyến lấy cảm hứng từ Tetris cổ điển nhưng được nâng cấp toàn diện về đồ họa, âm thanh và cơ chế thi đấu:

- **🐉 Chế độ Đánh Boss (Thường · Tuần · Tháng):**
  - **Hỏa Long Ignis (50,000 HP):** Phun Bão Lửa thiêu rụi cột khối theo chu kỳ.
  - **Thủy Quái Leviathan (100,000 HP):** Gọi 1–5 đợt Sóng Thần ngẫu nhiên ở mọi hàng theo hai hướng trái/phải.
  - **Rồng Băng Frostwyrm (200,000 HP):** Đóng băng khu vực trên bảng; phá đủ 2 hàng để giải băng.
- **🧱 Chế độ Cơ Bản (Classic):** Xếp gạch leo cấp, tính điểm chuỗi Combo và lưu thành tích lên Bảng xếp hạng (Hôm nay / Tuần này / Mọi thời đại).
- **⚔️ Chế độ Multiplayer 1v1 & Đấu AI:**
  - Tạo **Phòng Public** hoặc **Phòng Riêng** (mã 5 ký tự) để đấu trực tiếp thời gian thực với bạn bè.
  - Đấu 1v1 với **AI** ở 4 cấp độ (*Dễ, Trung bình, Khó, Siêu khó*).
  - Hệ số nhân điểm tốc độ (tối đa **x3.5**) khi phá hàng dồn dập trong 10 giây; quy tắc vượt vạch đỉnh và so điểm công bằng.
- **🎬 Tự quay & Thư viện Highlight:** Tự động ghi lại các pha đặt khối siêu tốc, Tetris/Combo nhanh chuẩn hoặc bấm `H` để lưu nhanh **10 giây vừa chơi**, hỗ trợ phát lại (kể cả chế độ chậm `0.5x`) và xuất video `.webm`.
- **🎨 Tùy biến giao diện & âm thanh:** 4 kiểu dáng khối (*Ngọc Pha Lê, Hologram Laser, Thạch Thủy Tinh, Vát Nổi Retro*), hiệu ứng giọt nước, rung chấn màn hình, khối mờ định vị (Ghost Piece) và âm thanh tổng hợp trực tiếp bằng Web Audio API.

---

## 2. Dành cho ai?

- **Học sinh, sinh viên:** Giải trí nhanh sau giờ học trên trình duyệt mà không cần cài đặt phần mềm nặng, chơi được ngay trên laptop hoặc điện thoại.
- **Người yêu thích game Tetris & đối kháng nhẹ:** Thử thách phản xạ tốc độ cao, săn Boss hoặc thi đấu 1v1 cùng bạn bè.
- **Nhóm phát triển học tập môn Tin học / Lập trình Web:** Tham khảo kiến trúc kết hợp Canvas 2D, WebSocket thời gian thực, Express và cơ sở dữ liệu trực tuyến.

---

## 3. Cách dùng

### A. Chơi trực tiếp trên trình duyệt

1. Mở trang web và chọn **Chơi ngay** hoặc chuyển sang các tab **Bảng xếp hạng**, **Thư viện Highlight**, **Hướng dẫn**, **Cài đặt**, **Giới thiệu**.
2. *(Khuyến nghị)* Vào mục **Đăng nhập / Tạo tài khoản** để đồng bộ cài đặt cá nhân, lưu kỷ lục lên Bảng xếp hạng và hiển thị tên riêng trong phòng Multiplayer.
3. Chọn chế độ chơi mong muốn: **Đấu Boss**, **Cơ Bản**, hoặc **Multiplayer / Đấu AI**.

#### Phím điều khiển trên máy tính

| Phím | Chức năng |
| :--- | :--- |
| `←` `→` | Di chuyển khối trái / phải |
| `↑` | Xoay khối |
| `↓` | Rơi nhanh (Soft Drop) |
| `Space` | Thả rơi ngay lập tức (Hard Drop) |
| `C` | Giữ / đổi khối dự trữ (Hold) |
| `P` | Tạm dừng / Tiếp tục |
| `R` | Chơi lại ván mới |
| `H` | Lưu Highlight **10 giây** vừa chơi |

> Trên điện thoại hoặc máy tính bảng, giao diện tự động hiển thị bộ nút điều khiển cảm ứng trực quan ngay bên dưới bàn chơi.

---

### B. Truy cập & sử dụng bản triển khai trên Vercel

Website đã được triển khai trực tuyến trên **Vercel**, người chơi có thể mở trực tiếp bằng trình duyệt mà không cần cài đặt hay chạy máy chủ cục bộ:

- **Link truy cập ứng dụng:** [https://tetris-dragonbydo-31g6law9y-tetrisers.vercel.app/](https://tetris-dragonbydo-31g6law9y-tetrisers.vercel.app/)
- **Thiết bị hỗ trợ:** Máy tính (Windows/macOS/Linux) và điện thoại/máy tính bảng (trình duyệt Chrome, Safari, Edge). Hỗ trợ cài đặt thành **PWA** để mở trực tiếp như ứng dụng và chơi ngoại tuyến (Cơ bản, Đánh Boss, Đấu AI).
- **Cấu hình triển khai (dành cho thành viên quản lý Vercel):**
  - Các biến môi trường cần thiết được khai báo trong mục **Project Settings → Environment Variables** trên Vercel (dựa theo tên biến tham chiếu trong `.env.example`, tuyệt đối không đưa giá trị khóa API hay mật khẩu lên README/repo).
  - Nếu tách riêng máy chủ WebSocket/Multiplayer (ví dụ trên Railway bằng `railway.json` / `Procfile`), khai báo thêm `VITE_API_URL` và `VITE_WS_URL` trên Vercel để phòng Đấu Online 1v1 kết nối tới máy chủ thời gian thực.
  - Mỗi khi đẩy mã nguồn mới lên nhánh chính của kho lưu trữ, Vercel sẽ tự động build (`npm run build`) và cập nhật phiên bản mới.

---

## 4. Công nghệ sử dụng

| Thành phần | Công nghệ / Thư viện |
| :--- | :--- |
| **Giao diện & Đồ họa Game** | HTML5 Canvas 2D, CSS3 (Custom Properties, Grid/Flexbox), Font *Be Vietnam Pro* & *JetBrains Mono*, PWA (Service Worker & Web App Manifest) |
| **Logic & Ngôn ngữ** | JavaScript / TypeScript, React 19, Vite, Vitest (kiểm thử tự động) |
| **Âm thanh** | Web Audio API (tổng hợp hiệu ứng âm thanh arcade không cần file audio ngoài) |
| **Quay & Xuất Video** | Canvas Ring Buffer (`10s`), `MediaRecorder` API xuất video `.webm` |
| **Backend & Realtime Multiplayer** | Node.js, Express, WebSocket (`ws`) |
| **Lưu trữ & Xác thực** | Firebase Firestore, IndexedDB (lưu Highlight cục bộ) & `localStorage` (cài đặt/cache) |
| **Triển khai (Hosting)** | Vercel |

---

## 5. Thành viên thực hiện

| STT | Họ và tên |
| :---: | :--- |
| 1 | Ngô Văn Minh Đô |
| 2 | Cổ Kỳ Dũng |
| 3 | Võ Thanh Thiên Hà |
| 4 | Phạm Hồng Thịnh |
| 5 | Đặng Tăng Triệu |