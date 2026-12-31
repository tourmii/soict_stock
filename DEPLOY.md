# Tự động deploy: backend trên Railway, frontend trên Netlify

Mỗi lần push lên `main`, Railway build lại backend và Netlify build lại frontend. Chỉ cần thiết lập một lần theo các bước dưới.

## 1. MongoDB Atlas

Vào **Network Access** và thêm `0.0.0.0/0`, vì IP của Railway không cố định. Địa chỉ này cho phép kết nối từ mọi nơi, nên hãy dùng mật khẩu database mạnh.

## 2. Railway (backend)

Railway đã bỏ file cấu hình `railway.toml` (ngừng hỗ trợ từ 2027-01-01), nên mọi cài đặt nằm trong **Settings** của service backend:

| Mục | Giá trị |
|---|---|
| Source Repo / Branch | `tourmii/soict_stock` / `main` |
| Root Directory | `/backend` |
| Healthcheck Path | `/api/health` |
| Healthcheck Timeout | `300` |
| Watch Paths | `/backend/**` |

Railway tự nhận `backend/Dockerfile`. Watch Paths giúp các commit chỉ sửa báo cáo không kích hoạt deploy.

Trong **Variables**:

| Biến | Giá trị |
|---|---|
| `MONGODB_URI` | chuỗi kết nối Atlas (bắt buộc) |
| `FRONTEND_URL` | `https://soictstock.netlify.app` |
| `RESEND_API_KEY`, `EMAIL_FROM` | để gửi email xác thực |
| `GEMINI_API_KEY`, `GNEWS_API_KEY`, `MARKETAUX_API_KEY` | không bắt buộc |

Sau khi thêm biến phải bấm **Deploy** để áp dụng. Nếu không, biến chỉ nằm ở trạng thái chờ và server không đọc được.

Không đặt `PORT`, Railway tự cấp. File `.env` không được đưa lên GitHub nên Railway không đọc được.

Trong **Networking**, bấm **Generate Domain** để có địa chỉ của backend. Mở `https://<backend>.up.railway.app/api/health`, thấy `"status":"ok"` là được.

## 3. Netlify (frontend)

Site: https://soictstock.netlify.app. Nối site với repo, nhánh production là `main`. Lệnh build và thư mục đã có trong `netlify.toml`.

Trong **Environment variables**:

| Biến | Giá trị |
|---|---|
| `VITE_API_URL` | `https://<backend>.up.railway.app/api` |
| `VITE_WS_URL` | `wss://<backend>.up.railway.app/ws` |

Hai biến này được ghi vào bản build. Sau khi đổi, phải bấm **Trigger deploy** để build lại.

## Khi deploy báo lỗi

| Dấu hiệu | Nguyên nhân |
|---|---|
| Push lên `main` mà Railway không tạo deploy nào | Gói Railway đã hết hạn, hoặc thay đổi không nằm trong `backend/` |
| Log có `MONGODB_URI is missing` | Chưa nhập biến trên Railway |
| Log có `Cannot connect to MongoDB` | Sai chuỗi kết nối, hoặc Atlas chưa cho phép IP |
| `Healthcheck failed` sau 5 phút | Server không chạy lên được, xem Deploy Logs để biết lý do |
| Trang Netlify mở được nhưng không đăng nhập được | Thiếu `VITE_API_URL`, hoặc thiếu `/api` ở cuối |
| Giá không cập nhật từ server | Thiếu `VITE_WS_URL`, hoặc dùng `https` thay vì `wss` |
