# Tài liệu Thiết kế Kỹ thuật (Design) — Bảng xếp hạng Online

## 1. Lựa chọn công nghệ lưu trữ
Giữ nguyên kiến trúc hiện tại của BlockDrop Tetris (`index.html` + Vite + Express `server.ts`), bổ sung lớp dịch vụ dữ liệu online với **1 trong 2** nền tảng miễn phí phù hợp cho học sinh khối 11–12:

| Tiêu chí | Phương án A: **Supabase (Khuyến nghị)** | Phương án B: **Firebase Firestore** |
|---|---|---|
| Cơ sở dữ liệu | PostgreSQL (bảng `leaderboard_scores`) | NoSQL Document (collection `leaderboard_scores`) |
| Sắp xếp & Lọc ngày/tuần | SQL `WHERE day_key = ... ORDER BY score DESC LIMIT 10` rất trực quan | Query `where('dayKey', '==', ...)` + `orderBy('score', 'desc')` + `limit(10)` |
| Phân trang nhiều trang | Hỗ trợ `range(from, to)` trong Top 10 (5 dòng/trang · tối đa 2 trang) | Đọc Top 10 bản ghi rồi cắt trang 5 dòng/trang trên client để tiết kiệm lượt đọc |
| Bảo mật gói miễn phí | Row Level Security (RLS) cho phép `SELECT` và `INSERT` có kiểm tra ràng buộc | Firestore Security Rules kiểm tra kiểu dữ liệu, giới hạn ký tự và điểm hợp lệ |
| Thời gian chuẩn | `DEFAULT now()` từ PostgreSQL | `serverTimestamp()` từ Firestore |

> **Khuyến nghị cho nhóm 5 học sinh trong 3 tuần:** Chọn **1 nền tảng duy nhất** ngay từ Tuần 1 (ưu tiên **Supabase** nếu nhóm muốn viết truy vấn SQL quen thuộc ở Tin học 11–12, hoặc **Firebase Firestore** nếu đã có sẵn tài khoản Google/Firebase). Tài liệu dưới đây mô tả cấu trúc tương đương cho cả 2 để dễ triển khai.

---

## 2. Thiết kế Cấu trúc Dữ liệu (Database Schema)

### 2.1. Trường dữ liệu thống nhất cho 1 bản ghi điểm
| Tên trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
|---|---|---|---|
| `id` | UUID / Auto ID | Có | Khóa chính tự sinh của bản ghi |
| `name` | String (1–14 ký tự) | Có | Tên hiển thị học sinh nhập khi lưu điểm |
| `score` | Integer (`1 .. 10_000_000`) | Có | Điểm đạt được cuối ván |
| `level` | Integer (`1 .. 999`) | Có | Cấp độ đạt được |
| `lines` | Integer (`0 .. 99999`) | Có | Số hàng đã xóa |
| `mode` | `'classic'` | Có | Chỉ chấp nhận chế độ chơi Cơ bản (`'classic'`) |
| `day_key` / `dayKey` | String (`YYYY-MM-DD`) | Có | Khóa ngày theo múi giờ `Asia/Ho_Chi_Minh` (VD: `2026-11-20`) |
| `week_key` / `weekKey` | String (`YYYY-Www`) | Có | Khóa tuần ISO theo `Asia/Ho_Chi_Minh` (VD: `2026-W47`) |
| `created_at` / `createdAt` | Timestamp | Có | Thời điểm máy chủ ghi nhận bản ghi (dùng để hiển thị giờ:phút và ngày) |

### 2.2. Định nghĩa SQL (Nếu dùng Supabase)
```sql
CREATE TABLE public.leaderboard_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(14) NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 14),
  score integer NOT NULL CHECK (score > 0 AND score <= 10000000),
  level integer NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 999),
  lines integer NOT NULL DEFAULT 0 CHECK (lines >= 0),
  mode text NOT NULL DEFAULT 'classic' CHECK (mode = 'classic'),
  day_key text NOT NULL,
  week_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_lb_day_score ON public.leaderboard_scores (day_key, score DESC, created_at ASC);
CREATE INDEX idx_lb_week_score ON public.leaderboard_scores (week_key, score DESC, created_at ASC);
CREATE INDEX idx_lb_all_score ON public.leaderboard_scores (score DESC, created_at ASC);
```

### 2.3. Định nghĩa Firestore Collection (Nếu dùng Firebase)
- **Collection:** `leaderboard_scores/{recordId}`
- **Composite Indexes cần bật trong Firebase Console:**
  1. `dayKey` (Ascending) + `score` (Descending) + `createdAt` (Ascending)
  2. `weekKey` (Ascending) + `score` (Descending) + `createdAt` (Ascending)

---

## 3. Quy tắc bảo mật (Security Rules)

### 3.1. Nếu dùng Supabase RLS
```sql
ALTER TABLE public.leaderboard_scores ENABLE ROW LEVEL SECURITY;

-- Ai cũng có thể xem bảng xếp hạng
CREATE POLICY "Public read leaderboard"
  ON public.leaderboard_scores FOR SELECT
  USING (true);

-- Cho phép thêm điểm mới hợp lệ (không cho phép UPDATE hay DELETE từ client)
CREATE POLICY "Public insert valid score"
  ON public.leaderboard_scores FOR INSERT
  WITH CHECK (
    char_length(trim(name)) BETWEEN 1 AND 14
    AND score > 0
    AND score <= 10000000
    AND level >= 1
    AND lines >= 0
    AND mode = 'classic'
  );
```

### 3.2. Nếu dùng Firebase Firestore Rules
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /leaderboard_scores/{recordId} {
      allow read: if true;
      allow create: if request.resource.data.keys().hasOnly([
          'name', 'score', 'level', 'lines', 'mode', 'dayKey', 'weekKey', 'createdAt'
        ])
        && request.resource.data.name is string
        && request.resource.data.name.size() >= 1
        && request.resource.data.name.size() <= 14
        && request.resource.data.score is int
        && request.resource.data.score > 0
        && request.resource.data.score <= 10000000
        && request.resource.data.level is int
        && request.resource.data.level >= 1
        && request.resource.data.lines is int
        && request.resource.data.lines >= 0
        && request.resource.data.mode == 'classic'
        && request.resource.data.dayKey is string
        && request.resource.data.dayKey.matches('^\\d{4}-\\d{2}-\\d{2}$')
        && request.resource.data.weekKey is string
        && request.resource.data.weekKey.matches('^\\d{4}-W\\d{2}$')
        && request.resource.data.createdAt == request.time;
      allow update, delete: if false;
    }
  }
}
```
> **Lưu ý:** Cả 2 cấu hình đều không cho phép người chơi sửa hoặc xóa dữ liệu đã lưu trên cloud.

---

## 4. Kiến trúc tích hợp vào code hiện tại

### 4.1. Cấu hình môi trường (Không hardcode key bí mật)
- Đặt thông tin kết nối công khai ở biến môi trường Vite (`.env` / `.env.example`, không commit `.env` lên Git):
  - Nếu dùng Supabase: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  - Nếu dùng Firebase: `firebase-applet-config.json` (hoặc `VITE_FIREBASE_*`).
- Tuyệt đối không đưa `SERVICE_ROLE_KEY` hoặc Firebase Admin credentials vào frontend.

### 4.2. Tính `dayKey` và `weekKey` chuẩn múi giờ Việt Nam
- Viết hàm dùng chung `getVietnamTimeKeys(date = new Date())`:
  - Quy đổi sang `Asia/Ho_Chi_Minh` bằng `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })` để lấy `dayKey = YYYY-MM-DD`.
  - Tính tuần ISO-8601 (`weekKey = YYYY-Www`, Thứ Hai là ngày đầu tuần) từ ngày vừa quy đổi để đảm bảo học sinh chơi lúc 23:50 hay 00:05 không bị lệch ngày/tuần.

### 4.3. Luồng dữ liệu trên giao diện `#page-leaderboard`
1. **Khi lưu điểm (`savePlayerRecordIfNeeded`, chỉ chế độ Cơ bản):**
   - Kiểm tra `game.gameMode === 'classic'`, khóa nút Lưu trong lúc đang gửi (`isSaving = true`) để chống bấm đúp.
   - Gọi hàm `onlineLeaderboard.submitScore(payload)`.
   - Song song lưu 1 bản sao dự phòng vào `localStorage` để nếu mất mạng vẫn có dữ liệu xem lại và đồng bộ sau.
2. **Khi mở trang Bảng xếp hạng (`renderLeaderboard`):**
   - Hiển thị trạng thái đang tải ngắn (`Đang tải bảng xếp hạng...`).
   - Gọi `onlineLeaderboard.fetchScores({ period: 'daily' | 'weekly' | 'all', limit: 10, page, pageSize: 5 })` để lấy tối đa **Top 10** bản ghi cao nhất theo bộ lọc thời gian và chia 5 dòng/trang.
   - Render 6 cột: `Hạng` | `Tên người chơi` | `Điểm` | `Level` | `Hàng` | `Thời gian` (`HH:mm · dd/MM/yyyy`).
   - Render thanh phân trang `#lbPagination` (`‹ Trước`, các số trang `1, 2`, `Sau ›`).
3. **Khi mất mạng:**
   - Bắt lỗi mạng trong `try/catch`, hiển thị dòng thông báo nhẹ kèm nút **Thử lại** và tự động hiển thị danh sách dự phòng cục bộ nếu có.
