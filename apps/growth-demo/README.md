# Gee-O Growth Space

Một demo độc lập bằng Next.js + shadcn/ui (Radix), không thay đổi LMS đang có.

## Chạy thử

Yêu cầu Node.js 22.18+ (Node 24 được khuyến nghị).

```sh
cd apps/growth-demo
npm install
npm run dev
# http://localhost:3200
```

```sh
npm test
npm run typecheck
npm run build
npm start
```

## Luồng demo

1. Mở **Đánh giá năng lực** → chọn Minh Anh → bộ Nói.
2. Ngày `2026-12-20`, mẫu B, chọn mức 3 cho cả ba tiêu chí; ghi bằng chứng và lưu.
3. Minh Anh đã có mẫu A ngày trước: outcome chuyển sang vững vàng.
4. Mở **Huy hiệu & thành tựu** → thấy thành tựu Nói và XP được tính từ bằng chứng.
5. Đánh giá lại cùng ngày, chọn điều chỉnh và mức dưới 3: giữ bản gốc, thu hồi tín hiệu, tính lại XP.
6. Huy hiệu ghi nhận tay cần câu chuyện ≥8 ký tự; có thể thu hồi và giữ lịch sử.

Thư viện tách catalog 186 outcome, ba bộ đánh giá đề xuất, 359 dòng hoạt động gốc và cảnh báo chất lượng XLSX. Hai bảng trọng số gốc đều cộng thành 110%; không dùng để quyết định mastery. Ngưỡng trong demo chưa được hiệu chuẩn bằng dữ liệu học sinh thật. Khách quan được giáo viên ghi lại sau khi dùng học liệu ngoài lớp; không có audio tích hợp.

## Nguồn dữ liệu

Mặc định là lớp demo với dữ liệu trên trình duyệt (`geeo-growth-demo-v2`, `geeo-growth-badges-v1`). **Thiết lập demo** cho biết nguồn đang dùng và khôi phục dữ liệu mẫu; không dùng thao tác này để xóa dữ liệu máy chủ.

Lớp Appwrite thật nằm trong `appwrite/`; đọc `appwrite/README.md` để provision TablesDB, quyền lớp, gateway/Function và dữ liệu mẫu. Các biến public không phải bí mật:

```dotenv
NEXT_PUBLIC_APPWRITE_ENDPOINT=https://<appwrite-host>/v1
NEXT_PUBLIC_APPWRITE_PROJECT_ID=geeo-growth
NEXT_PUBLIC_GROWTH_GATEWAY_URL=https://<gateway-host>
```

Thiết lập ở thời điểm build; không đặt API key vào biến `NEXT_PUBLIC_*`. Sau cấu hình, vào Thiết lập → đăng nhập tài khoản giáo viên. Chỉ chuyển nguồn sau ping, xác minh tài khoản và tải thành công bản ghi. Đánh giá, trao và thu hồi huy hiệu tay gửi qua gateway/Function để kiểm tra quyền, điều kiện và ghi audit; không tự chuyển sang ghi cục bộ nếu máy chủ lỗi. XP chỉ đổi sau xác nhận máy chủ; huy hiệu và lịch sử thu hồi được tải lại từ Appwrite. Chế độ mẫu cục bộ giữ bộ sưu tập riêng, không nhận các ghi nhận máy chủ sau đăng xuất.

## Ranh giới

Không có học sinh thật, không gọi LMS, không thay thế auth hoặc dữ liệu Geeospace. Chưa phải nền tảng đánh giá được kiểm định; không xếp hạng so sánh học sinh. Dữ liệu bổ sung cho workbook cần chuyên môn phê duyệt trước triển khai thực tế.
