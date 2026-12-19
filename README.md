# FindImage — Web Lưu Trữ & Chia Sẻ Ảnh Gốc (Next.js + Cloudinary + MongoDB + Vercel)

Ứng dụng full-stack Next.js (App Router) cho phép lưu trữ ảnh giữ nguyên **100% chất lượng gốc** trên **Cloudinary**, quản lý metadata/album/tag/lượt tải trong **MongoDB Atlas**, tạo link chia sẻ có ảnh preview đẹp (Open Graph) cho Facebook, Zalo, Telegram, X và tải ảnh gốc về máy chỉ bằng 1 chạm.

## Kiến trúc nổi bật (Tối ưu cho Vercel)

* **Signed Direct Upload lên Cloudinary:** Backend Next.js (`/api/uploads/signature`) cấp chữ ký tạm thời để trình duyệt tải thẳng file gốc lên Cloudinary — **vượt qua giới hạn 4.5 MB body của Vercel Serverless** và hỗ trợ tối đa 10 MB/ảnh của gói Cloudinary Free mà vẫn giữ API Secret tuyệt mật trên server.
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
   * `ADMIN_PASSCODE` *(khuyên dùng khi public: đặt mật khẩu bảo vệ thao tác tải lên / chỉnh sửa / xóa ảnh)*
4. Trong **MongoDB Atlas → Network Access**, thêm IP `0.0.0.0/0` để Vercel Serverless Functions kết nối được vào cluster.
5. Bấm **Deploy**.
