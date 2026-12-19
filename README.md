# FindImage — Web Lưu Trữ & Chia Sẻ Ảnh Gốc (Next.js + Cloudinary + MongoDB + Vercel)

Ứng dụng full-stack Next.js (App Router) cho phép lưu trữ ảnh giữ nguyên **100% chất lượng gốc** trên **Cloudinary**, quản lý metadata/album/tag/lượt tải trong **MongoDB Atlas**, tạo link chia sẻ có ảnh preview đẹp (Open Graph) cho Facebook, Zalo, Telegram, X và tải ảnh gốc về máy chỉ bằng 1 chạm.

## Kiến trúc nổi bật (Tối ưu cho Vercel)

* **Quản lý theo Thư mục kiểu Windows Explorer:** Hỗ trợ chọn **cả thư mục từ máy tính** (`webkitdirectory`), tự lấy tên thư mục và giữ nguyên thứ tự ảnh tự nhiên (`1, 2, 3...`), cho phép **sắp xếp thứ tự cả các thư mục chính** (kéo thả trên máy tính hoặc nút `← / →` trên điện thoại, lưu MongoDB + đồng bộ Redis) lẫn sắp xếp ảnh bên trong từng thư mục.
* **Chia sẻ nguyên cả Thư mục qua Zalo / MXH (`/folders/[slug]`):** Gửi 1 link duy nhất cho người nhận — hiển thị sẵn đúng thứ tự đã sắp xếp (chế độ Lưới Explorer hoặc Cuộn dọc liền mạch), có ảnh preview Open Graph (`1200×630`), hỗ trợ **Xuất & gửi 1 file PDF nhiều trang** (đúng thứ tự Trang 1 → Trang 2 → ..., không nén lại ảnh gốc), **Ghép 1 ảnh HD**, **Gửi lần lượt**, và **Tải tất cả (.zip)**.
* **Sao chép & Dán ảnh tức thì (Copy & Paste):** Nút **Copy ảnh** 1 chạm trên từng ảnh và **Copy ảnh ghép** cho nhiều ảnh (tương thích Safari, Chrome, Edge — dán `Ctrl+V` thẳng vào Zalo / Messenger / Word); hỗ trợ bấm **`Ctrl+V`** bất cứ đâu hoặc bấm nút **Dán ảnh** để upload ảnh từ Clipboard / ảnh chụp màn hình lên thẳng thư mục hiện tại.
* **Tối ưu hiệu năng & Mobile mượt 60fps:** `React.cache()` gom trùng lặp truy vấn MongoDB, `after()` ghi lượt xem bất đồng bộ không chặn HTML, tải động (`dynamic import`) cho `JSZip`, `pdf-lib` và các hộp thoại modal, skeleton loading tức thì (`loading.tsx`), `staleTimes` cache điều hướng client 30 giây, và `content-visibility: auto`.
* **Tối ưu Mobile UI/UX & PWA:** Thanh thao tác cố định vùng ngón cái (Bottom Action Bar) hỗ trợ safe-area iOS/Zalo, vuốt trái/phải chuyển ảnh trong Lightbox, bottom-sheet tải ảnh lên, và `manifest.webmanifest` hỗ trợ "Thêm vào màn hình chính" như ứng dụng di động.
* **Signed Direct Upload lên Cloudinary + Tự tối ưu ảnh > 10 MB:** Ảnh ≤ 10 MB được giữ nguyên 100% file gốc; ảnh > 10 MB được tự động nén thông minh bằng tìm kiếm nhị phân chất lượng JPEG ngay trên trình duyệt xuống sát ~9.85 MB (ưu tiên giữ nguyên 100% độ phân giải gốc trước khi giảm kích thước) để vượt giới hạn 10 MB gói Cloudinary Free.
* **Xác thực ảnh phía Server:** Trước khi lưu vào MongoDB (`POST /api/images`), backend gọi Cloudinary Admin API (`cloudinary.api.resource`) để xác minh file thật, độ phân giải thật và dung lượng thật.
* **Hiển thị siêu nhẹ — Tải về 100% gốc:**
  * Lưới ảnh và lightbox dùng URL biến đổi động (`f_auto,q_auto`) giúp tiết kiệm băng thông Cloudinary.
  * Nút **Tải ảnh gốc về máy** (`/api/images/[id]/download`) ghi nhận lượt tải vào MongoDB rồi chuyển hướng tới file gốc kèm `fl_attachment` để trình duyệt tải thẳng file gốc không nén.
* **Chia sẻ mạng xã hội chuẩn SEO / Open Graph:** Mỗi ảnh có trang riêng `/images/[id]` với `generateMetadata` sinh `og:image` (1200×630) và Twitter Card sắc nét khi dán lên Facebook, Zalo, Telegram, X, Discord, cộng thêm Web Share API cho điện thoại.

## Chạy ở máy cá nhân (Local)

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.

Kiểm tra nhanh trạng thái kết nối MongoDB & Cloudinary tại:
`http://localhost:3000/api/health`

## Triển khai lên Vercel

1. Đẩy source code lên GitHub (lưu ý file `.env.local` đã nằm trong `.gitignore`, không đẩy lên Git).
2. Import repository vào **Vercel**.
3. Trong **Project Settings → Environment Variables**, thêm các biến sau (tham khảo `.env.example`):
   * `CLOUDINARY_URL`
   * `CLOUDINARY_FOLDER` (ví dụ `findimage`)
   * `MONGODB_URI`
   * `MONGODB_DB` (ví dụ `findimage`)
   * `UPSTASH_REDIS_REST_URL` *(tùy chọn — bật Redis cache siêu tốc trên Vercel Serverless)*
   * `UPSTASH_REDIS_REST_TOKEN` *(tùy chọn — token đi kèm Upstash Redis)*
   * `ADMIN_USERNAME` *(tên đăng nhập quản trị — khóa Trang chủ & mọi thao tác sửa/xóa/tải lên)*
   * `ADMIN_PASSWORD` *(mật khẩu đăng nhập quản trị)*
   * `AUTH_SECRET` *(chuỗi bí mật 64 ký tự ngẫu nhiên để ký cookie phiên đăng nhập `HttpOnly`)*
4. Trong **MongoDB Atlas → Network Access**, thêm IP `0.0.0.0/0` để Vercel Serverless Functions kết nối được vào cluster.
5. Bấm **Deploy**.

