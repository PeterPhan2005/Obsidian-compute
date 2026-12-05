# Demo walkthrough — khoảng 10–12 phút

Chuẩn bị: chạy Compose, mở website và Mailpit, dùng hai cửa sổ browser riêng để minh họa guest/customer và realtime. Dùng trạng thái DB sạch để coupon demo còn lượt; không reset dữ liệu cần giữ. Nếu nhóm đã xác minh Google trên môi trường sẽ quay, có thể trình diễn consent thật. Với cấu hình mặc định, cho thấy thông báo Google và dùng Password hoặc Email code để trình diễn đăng nhập.

1. **Home (1 phút):** giới thiệu OBSIDIAN COMPUTE; chỉ máy tính/linh kiện. New Products, Best Sellers và ba danh mục. Chuyển trang ngay trong một section.
2. **Catalog/detail (1–2 phút):** keyword search, brand + khoảng giá + category/rating, bốn sort tên/giá, pagination. Mở một sản phẩm, ba ảnh, mô tả, hai variants và stock/giá khác nhau.
3. **Comments/realtime (1 phút):** guest comment ở cửa sổ A, cửa sổ B cập nhật không reload. Đăng nhập customer đánh giá sao; guest không rate được.
4. **Guest checkout (2 phút):** tăng/giảm/xóa giỏ không reload. Nhập người nhận, code `ZZ999` không hợp lệ, `HELLO` hợp lệ và hiện số giảm. Nhập `DEMO-DECLINE` để thử thanh toán bị từ chối, sau đó `DEMO-APPROVE` để hoàn tất. Mở receipt và Mailpit confirmation.
5. **Identity/account (1–2 phút):** đăng nhập chính email guest bằng OTP từ Mailpit, xem đơn trước đó. Profile, hai địa chỉ/default, đặt/đổi mật khẩu và reset. Nêu việc Google sign-in cần OAuth client riêng theo [hướng dẫn thiết lập](GOOGLE_OAUTH_SETUP.md).
6. **Loyalty (1 phút):** xem points ledger, đặt đơn tiếp dùng điểm; nêu 1 điểm =1.000đ, tích floor(total paid/10.000), không dùng điểm mới trong chính đơn đó.
7. **Admin (2 phút):** `admin@obsidian.local`, product/edit/upload/stock, category scope, customer ban/unban, orders newest-first/20 per page/date filters, detail và next status, coupon create với max 10/no expiry.
8. **Dashboards/scaling (1 phút):** simple/advanced, year mặc định, quarter/month/week/custom, groupBy và category charts. Chạy `docker compose ps`; gọi health nhiều lần thấy api-a/api-b, dùng hai tab để thấy shared realtime.

Quay thao tác thực tế, chữ đủ đọc, tối thiểu 1080p và lời nói rõ. Không dành thời lượng cho lý thuyết dài. Không trình chiếu `.env`, client secret, session/receipt tokens trong developer tools. Không nhận bonus chưa làm.

## Cảnh 29–35 · Điều chỉnh cho checkpoint cuối

Giữ footage cảnh 01–28 và attribution checkpoint gắn với footage hoặc minh chứng gốc. `kich_ban_demo.md` và `kich_ban_demo_canh_29-35.md` là kịch bản làm việc của nhóm. Phần dưới đây thay thế các bước đã cũ khi quay tiếp và giữ nguyên thứ tự bảy cảnh.

**Chuẩn bị.** Inventory của lần rollout trước ghi nhận frontend sửa từ `main` tại `1554d6f` trên hai stack, mỗi stack giữ backend tương thích của mình. Dùng inventory hiện hành để xác nhận đúng image trước khi quay. Trước khi quay, kiểm tra đúng project, URL, health và hai API replicas. Nếu 8080 đang dừng, chỉ tiếp tục sau khi xác nhận cấu hình đã pin của stack ghi hình để tránh thay image hoặc dùng sai project. Dùng stack demo cô lập cho các thao tác đổi stock, archive hoặc dừng dịch vụ. Dùng cửa sổ Guest và Admin riêng.

29. **MiniLM.** Gửi yêu cầu tiếng Anh theo ngữ nghĩa. Nói “mặc định tối đa ba kết quả, ba thẻ mỗi trang”. Hiển thị giá của variant đủ điều kiện và request ONNX/WASM từ storefront nếu trình duyệt thực sự tải trong lượt ghi hình.
30. **Việt/Anh và Top-K.** Giữ ví dụ tiếng Việt theo mục đích sử dụng. Thêm `Laptop dưới 30 triệu, số lượng 4` hoặc `Find four notebooks costing less than 30000000 VND`. Nếu đủ hàng, hiện 3 + 1 trên hai trang. Chỉ ra yêu cầu chỉ lọc bỏ qua model và đối chiếu giá/tồn kho hiện hành. Hiển thị số lượng thật khi thiếu ứng viên.
31. **Giới hạn.** Giữ ví dụ nhu cầu ngoài Catalog và câu khẳng định `không chỉ`. RAM/SSD/VRAM chính xác đã có hỗ trợ theo danh mục/variant. Dùng `Show a 144 Hz monitor` cho ví dụ điều kiện ngoài khả năng parser. Với `64 GB RAM`, mô tả kết quả theo stock thực tế hoặc yêu cầu làm rõ của UI.
32. **Elasticsearch.** Tìm `Northstar` hoặc prefix `nor`, cho thấy filter/pagination và header `X-Search-Backend: elasticsearch`. Dùng alias `products-v2` khi kiểm tra count. Đọc giá trị quan sát được.
33. **Đồng bộ.** Đổi tên sản phẩm thử sang tên chứa từ khóa duy nhất, giữ slug, đợi hit Elasticsearch và đối chiếu header. Archive đúng sản phẩm thử và kiểm tra nó biến mất khỏi Catalog. PostgreSQL quyết định trạng thái public.
34. **Fallback và recovery.** Trên stack biệt lập đã chuẩn bị, ghi header Elasticsearch trước khi dừng, PostgreSQL sau khi dừng, rồi Elasticsearch sau khi phục hồi. Kiểm count bằng `products-v2`. Giữ named volumes.
35. **Tổng kết.** Dùng [run main cuối](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/47289614718) hoặc [run fix-issue cuối](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/47288016784). Nêu đúng 69 backend/OAuth và 114 Chromium E2E của run được chiếu. 54 mục checklist và 8 unit test AI intent chạy riêng. Giữ `068bb1e`, run `45983344230` và 112/112 làm bằng chứng lịch sử khi dùng capture tương ứng. Chỉ tổng kết nội dung đã có footage.

Từ `source/` của project đang demo, kiểm alias theo lệnh sau. Với terminal của kịch bản cũ, thêm `-p $demo` sau `docker compose` và giữ nguyên cấu hình Compose của project đó.

```powershell
docker compose exec -T elasticsearch curl -fsS http://127.0.0.1:9200/products-v2/_count
curl.exe -sS -D - -o NUL "http://localhost:8080/api/v1/products?q=Northstar"
```

Duyệt footage ghép, âm thanh và độ phân giải 1080p trở lên, cùng coverage theo Rubrik trước khi xuất `demo.mp4`. Hướng dẫn này mô tả các bước cần thu, tình trạng video cuối xem ở [trạng thái nộp bài](IMPLEMENTATION_STATUS.md#chuẩn-bị-gói-nộp).
