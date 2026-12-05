OBSIDIAN COMPUTE — Node.js Final Project

1. Khởi động

Dùng Docker Desktop hoặc Docker Engine với Docker Compose v2 và Linux
containers. Khuyến nghị cấp ít nhất 4 GB RAM cho Docker. Để trống cổng 8080
và 8025. Mở terminal tại thư mục chứa Readme.txt sau khi giải nén và chạy:

    cd source
    docker compose up -d

Lần đầu có thể mất vài phút. Docker tải base images, npm packages và AI model
đã pin, build ứng dụng, chạy migration và seed dữ liệu demo. Máy chấm chỉ cần
Docker và kết nối đến các nguồn tải trong lần build sạch. Chạy
docker compose ps --all để kiểm tra. Service init cần kết thúc với mã 0.

    Website    http://localhost:8080
    API health http://localhost:8080/api/v1/health
    Mailpit    http://localhost:8025

2. Tài khoản có sẵn và thanh toán thử

Tại http://localhost:8080/login, chọn Password:

    Admin       admin@obsidian.local / ObsidianAdmin!2026
    Customer    alex@example.com / ObsidianCustomer!2026
    Customer    jordan@example.com / ObsidianCustomer!2026

Tài khoản sam@example.com dùng Email code và đọc mã trong Mailpit. Mailpit
cũng nhận email khôi phục mật khẩu và xác nhận đơn hàng. Google sign-in cần
credentials riêng. Khi chưa cấu hình, trang đăng nhập hiển thị thông báo
thay cho nút Continue with Google. Password và Email code vẫn dùng được.

Ở Cart/Checkout, dùng DEMO-DECLINE để thấy giao dịch bị từ chối và không
tạo đơn. Dùng DEMO-APPROVE để hoàn tất đơn hợp lệ và xem email xác nhận.
Đây là sandbox nội bộ dùng dữ liệu giả, không xử lý tiền hay thẻ thật.

3. Kết thúc và tài liệu

Trong source/, chạy docker compose down để dừng và giữ các named volumes.
Dùng đúng URL localhost khi chấm trên máy chạy Docker. Hướng dẫn LAN,
cấu hình môi trường và tùy chọn chạy image GHCR nằm trong source/README.txt.
Cách chấm từ source chỉ yêu cầu lệnh Compose ở trên.

    source/README.txt              Hướng dẫn vận hành và demo đầy đủ
    docs/GOOGLE_OAUTH_SETUP.md      Cấu hình Google theo môi trường
    docs/DEMO_WALKTHROUGH.md        Trình tự trình diễn
    docs/IMPLEMENTATION_STATUS.md  Nghiệm thu, giới hạn, checklist nộp bài
    docs/ASSET_SOURCES.md          Nguồn và giấy phép ảnh minh họa

Bốn Bonus đã triển khai gồm GitHub Actions/GHCR, Microservices, Elasticsearch
và AI Product Recommendations. Xem bốn hướng dẫn trong Bonus/. Trong Catalog
có AI Product Recommendations tiếng Việt và tiếng Anh. Lượt gợi ý theo ngữ
nghĩa đầu tải model từ website. Catalog dùng dữ liệu học thuật cho tên, giá
và thông số. Ảnh minh họa có ghi nguồn.
