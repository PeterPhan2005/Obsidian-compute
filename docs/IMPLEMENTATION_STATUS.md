# OBSIDIAN COMPUTE — trạng thái triển khai

Baseline ứng dụng là `1554d6f`. Bản nộp dùng baseline này và một sửa đổi cục bộ để timeline đơn hàng hiển thị theo timestamp giảm dần. API và dữ liệu đơn vẫn giữ hợp đồng của release. Hồ sơ học thuật chờ hoàn thiện.

## Đã triển khai

- React storefront và Admin tiếng Anh, theme light/dark, responsive.
- Catalog 60 sản phẩm demo / 6 danh mục / 120 variants; ảnh local có nguồn và attribution công khai. Chi tiết tên/giá/thông số là dữ liệu demo, ảnh minh họa theo nhóm sản phẩm.
- Mọi section homepage và catalog có phân trang thật; search, sort, bộ lọc kết hợp, chọn variant và stock độc lập.
- Guest comments và customer ratings từ hai Core API replicas được phát qua Redis Pub/Sub. Realtime Gateway đưa sự kiện đến product room trên Socket.IO.
- Auth OTP/password/recovery, Google OIDC, profile, nhiều địa chỉ/default address và merge guest cart.
- Checkout nhiều bước, sandbox thành công/thất bại, coupon, điểm, receipt, guest tự tạo tài khoản và xem lại đơn sau xác minh email.
- Transaction checkout có khóa giỏ/variant/user/coupon và idempotency; order/status/items lưu snapshot; email outbox có worker/retry.
- Admin product/category/inventory/upload, user ban/update, order/status, discount create/detail và hai dashboards tính từ DB.
- Docker tự build/migrate/seed. Hai Core API replicas sau Nginx dùng chung PostgreSQL cho session/cart, cùng với Realtime Gateway và Notification Worker chạy bằng entrypoint riêng. PostgreSQL, media và Elasticsearch có volume riêng.

## Bonus

- **ISSUE 17.1 — CI/CD.** GitHub Actions build và verify trước khi phát hành hai image đã kiểm thử lên GHCR. Chạy image qua Docker Compose là bước triển khai riêng.
- **ISSUE 17.2 — Microservices.** Core API, Realtime Gateway và Notification Worker chạy bằng cùng Backend image. Redis Pub/Sub chuyển sự kiện tương tác đến Gateway, còn PostgreSQL outbox chuyển công việc email đến Worker.
- **ISSUE 17.4 — Elasticsearch.** Tìm kiếm từ khóa và relevance chạy qua Elasticsearch. PostgreSQL quyết định visibility, bộ lọc, sort tường minh, tổng và phân trang, đồng thời cung cấp SQL fallback. Alias hiện hành là `products-v2`. Đối chiếu số đo seed lịch sử trong Bonus 03.
- **ISSUE 17.3 — AI-related Features.** Trong Catalog, mở **AI product recommendations**. Yêu cầu tiếng Việt hoặc tiếng Anh hỗ trợ Top-K, lọc giá và thông số theo variant còn hàng. MiniLM chạy qua Web Worker/WASM cho yêu cầu ngữ nghĩa. Yêu cầu chỉ lọc bỏ qua inference. Xem hướng dẫn chi tiết và giới hạn trong Bonus 04.

Bằng chứng chi tiết theo từng Bonus nằm trong [CI/CD](../Bonus/01_CI_CD.md), [Microservices](../Bonus/02_Microservices.md), [Elasticsearch](../Bonus/03_Elasticsearch.md) và [AI Product Recommendation](../Bonus/04_AI_Product_Recommendation.md).

## Cải tiến đã nghiệm thu

Báo cáo nghiệm thu ghi **54/54 PASS** trên candidate từ `d3c925a`. Các yêu cầu gốc trong `Obsidian-Compute-Checklist.md` được giữ nguyên. Tóm tắt đủ sáu nhóm:

1. **Motion Design và Micro-interactions (12).** Hover, button press, card lift, image zoom, focus, fade/slide, skeleton theo tải thật, stagger cho thẻ AI, success feedback, disclosure, chuyển trạng thái và animation biểu đồ.
2. **Theme và chuyển cảnh (6).** Dark mặc định, lựa chọn light/dark lưu qua reload, route/pagination transitions, gallery crossfade, phản hồi Add to Cart sau thành công và reduced motion.
3. **Advanced UI/UX Batch 01–04 (12).** Giữ ngữ cảnh Catalog, filter chips và breadcrumb; cache, prefetch theo hover/focus và progressive rendering; thông số theo variant, lightbox và sticky Add to Cart trên mobile; autocomplete tối đa sáu kết quả, Quick View và Mini Cart Drawer.
4. **Search, Catalog, Responsive và Accessibility (6).** Tìm theo tiền tố, gập chữ hoa và dấu, xử lý composition IME, SQL fallback cùng ngữ nghĩa prefix, cuộn về đầu lưới khi đổi trang, tránh nhảy layout khi refetch và hỗ trợ drawer/focus/bàn phím ở các viewport đã kiểm.
5. **AI Product Recommendations (11).** MiniLM trên thiết bị, intent song ngữ, Top-K thay đổi, mặc định ba và ba thẻ/trang, sắp giá, lọc cấu hình, giá theo variant, semantic hoặc filter-only, trạng thái thiếu kết quả, yêu cầu mới thay thế yêu cầu cũ và ổn định layout trong khi chờ.
6. **Security, Reliability và Performance (7).** Cập nhật dependency và xử lý token/log OAuth, giới hạn số lượng giỏ 999 và chặn cập nhật sản phẩm archived, bảo toàn địa chỉ Checkout và khôi phục receipt UUID không phân biệt hoa/thường, chống chồng request rating trong lượt xem hiện tại, tính dashboard cùng snapshot dữ liệu, gzip và tái sử dụng asset khi build cùng cleanup verifier có phạm vi.

Commit cuối bổ sung ba sửa chữa đã kiểm chứng. Biểu đồ tách được nhãn `1.5m` và `2.25m` mà vẫn giữ giá trị tooltip. AI parser bỏ các cụm giá đã hiểu khỏi phần mô tả ngữ nghĩa (ví dụ `costing less than`, `from lowest price` và `từ rẻ đến đắt`), nên yêu cầu chỉ lọc có thể bỏ qua inference. Trong Account Addresses, callback của lần lưu cũ giữ nguyên editor mới và bản nháp đang nhập. Các khẳng định này dựa trên báo cáo candidate và kiểm thử hồi quy đã lưu của commit cuối.

## Checkpoint ứng dụng cuối

- `1554d6f284993ea3f8ba1dc78bf7713e8620f4e1` là baseline feature freeze trên `main` và `fix-issue`. Image GHCR ở checkpoint này có trước bản sửa timeline trong source nộp.
- **54/54** là checklist nghiệm thu candidate. Báo cáo candidate ghi **69/69 backend/OAuth**, **113/113 Chromium** và **8/8 AI intent** ở các lượt riêng trước commit cuối.
- **69/69 backend/OAuth** và **114/114 Chromium E2E** ở mỗi run CI cuối. Metadata và log đã lưu ghi verify/publish thành công cả hai nhánh. [Main 47289614718](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/47289614718) · [Fix-issue 47288016784](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/47288016784).
- **8/8 AI intent** được chạy riêng trên checkpoint cuối bằng `node --test frontend/tests/recommendation-intent.test.js` từ `source/`. Đây là suite riêng với CI và checklist.
- Bản ghi triển khai cho thấy 8080 (ghi hình) và 8081 (preview) cùng dùng frontend đã sửa từ run `main` và giữ backend tương thích đã có của từng stack. Cặp GHCR đầy đủ dùng cho triển khai mới. Bảng digest và phạm vi đối chiếu ở [Bonus CI/CD](../Bonus/01_CI_CD.md#current-release-evidence).
- Log lịch sử nằm trong `final-corrective-release` và `checklist-acceptance` của workspace kỹ thuật. Audit ngày 05/12/2026 xác nhận trạng thái verify/publish trên GitHub API và bốn GHCR manifest công khai theo digest. Build và kiểm thử bản nộp dùng môi trường Docker cách ly.

## Kiểm chứng source nộp ngày 05/12/2026

Docker Compose build từ thư mục nộp, khởi động trên PostgreSQL mới, chạy đủ sáu migration và seed 60 sản phẩm với 120 variant. Do các cổng mặc định có stack đang sử dụng, audit chỉ đổi hai cổng host trong file ngoài gói. Cấu hình ứng dụng giữ mặc định.

`npm run verify -- --images` chạy với đúng hai image vừa build và nguồn đã đối chiếu SHA-256. Kết quả mới là **69/69 backend/OAuth fixture**, **114/114 Chromium** (gồm hồi quy timeline), không skip. Suite AI intent riêng đạt **8/8**. Probe Chrome riêng đạt **11/11**, gồm MiniLM dùng Catalog thật và tải ONNX/WASM từ cùng origin. Google thật vẫn cần cấu hình và một lượt kiểm riêng. Dữ liệu và log kiểm thử được giữ ngoài gói nộp.

## Cách kiểm thử và checkpoint lịch sử

Chạy `npm run verify` từ `source/` khi cần xác minh mới. Mỗi lượt tạo Compose project riêng `obsidian-test-<random-id>`, kiểm tra tài nguyên và cổng cô lập rồi chạy backend, OAuth fixture và Playwright. Khi thành công, script dọn project và các test volume thuộc lượt chạy, giữ báo cáo. Khi thất bại hoặc dùng `--keep`, script dừng project và giữ tài nguyên để xem lại. Chi tiết ở [source/README.txt](../source/README.txt).

Tại checkpoint `068bb1e`, [run 45983344230](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/45983344230) đạt **112/112** (66 backend/OAuth và 46 Playwright). Release `a0132ab` ghi **69/69** và **113/113** trong [run 47111032474](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/47111032474). Merge `5022e56` có hai test search/IME lỗi và Chromium **111/113** trong [run 47184310629](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/47184310629). Candidate sau `d3c925a` được chạy riêng như ghi ở trên.

Tại checkpoint Batch 07 `f74cabeb`, [Actions run 45803094915](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/45803094915) đạt 53 kết quả backend/OAuth và 29 Playwright, xác minh ID image của sáu container ứng dụng và phát hành hai image đã kiểm thử. Bằng chứng triển khai local cho checkpoint này gồm stack chạy bằng digest GHCR với `--no-build`.

Post-Batch 07 remediation `08f58ca` đạt 87/87 (58 backend/OAuth và 29 Playwright) tại local và [Actions run 45848810378](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/45848810378). Lượt publish-only retry thành công dùng artifact `15133545585` đã kiểm thử. Delivered-image smoke đạt 2/2 sau khi chọn lại truy vấn có dữ liệu seed.

Batch 08 `3c76f02` đạt 92/92 (58 backend/OAuth và 34 Playwright) tại local và [Actions run 45864609725](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/45864609725). Run xác minh sáu image ID và phát hành hai image từ artifact `15139697801`. Delivered-image smoke đạt 2/2, gồm Catalog và inference song ngữ. Hai digest thuộc checkpoint này nằm trong [AI guide](../Bonus/04_AI_Product_Recommendation.md).

Checkpoint lịch sử Candidate Batch 09 đạt production build và **94/94** (60 backend/OAuth và 34 Playwright) trên hai image local với `--images`, xác minh sáu container image ID và PostgreSQL `obsidian_test` cô lập. Stack build từ source cũng qua smoke tại `localhost:8080` và origin Wi-Fi HTTP thật với `APP_BASE_URL` tương ứng. Smoke LAN bao phủ guest/Customer checkout, session, comment/rating qua WebSocket và từ chối origin khác. Hai stack dùng IPAM override tạm ngoài cấu hình được commit. Các kết quả Batch 09 là bằng chứng local. Run CI và image GHCR ở trên vẫn thuộc từng checkpoint lịch sử.

### Phạm vi kiểm chứng Core đã ghi nhận

| Nhóm yêu cầu | Bằng chứng |
|---|---|
| A01–A09: Home/catalog/detail/filter/sort/pagination | Backend catalog assertions; E2E homepage, catalog và mobile detail |
| A10–A13: Comments/ratings/realtime | Backend guest/customer permissions. Realtime Gateway chuyển sự kiện từ cả hai Core replicas tới WebSocket clients |
| A14–A19: Cart/guest checkout/account history | Cart API, E2E guest checkout, OTP vào tài khoản guest, customer pages |
| A20, A22–A23: Register/password/address | Backend strict registration input, OTP single-use, change/reset, defaults; E2E address editing |
| A21: Google login | Fixtures xác minh luồng OIDC. Cấu hình Web OAuth client và callback theo môi trường. **Google consent/callback với tài khoản thật chưa xác minh** |
| A24–A31: Coupons/payment/idempotency/concurrency | Invalid quote, usage limit, hai checkout tranh lượt cuối/stock cuối, payment failure, repeated key |
| A32: Success/email | E2E receipt reload và order details; nội dung confirmation email đã đọc từ Mailpit |
| A33–A37: History/admin orders/coupons | Status transitions/timeline, order listing 20/page, dashboards/filter và coupon form E2E |
| A38–A39: Loyalty | Ví dụ 1 triệu →100 điểm; integer rounding; zero amount; simultaneous checkout và ledger reconciliation |
| A40–A41: Dashboards | Range/calendar/quarter buckets, totals/series reconciliation; E2E charts/time filters |
| A42: Product management | E2E tạo product, upload ba ảnh, hai variants, sửa stock, archive và kiểm tra DB-backed UI |
| A43–A45: Ban/RBAC/scope | Backend quyền guest/customer/admin, session revoked khi ban, checkout email bị ban bị chặn; taxonomy whitelist |
| A46: Responsive | Kiểm tra viewport overflow ở 375/768/1280/1440; screenshot homepage, product mobile và Admin mobile |
| A47: Horizontal scaling | Hai API healthy, cùng session/cart; cross-instance comment/rating events |
| A48: One-command startup | Stack mới khởi động bằng Compose: build → migration/seed → hai API healthy → Nginx |

Một test có thể bao phủ nhiều mục. Bảng trên mô tả phạm vi kiểm chứng kỹ thuật. Đánh giá rubric thuộc giảng viên.

- Test code: `source/backend/tests/`, `source/tests/e2e/`.
- Checkpoint ban đầu `1def636` lưu 20 kết quả backend và 7 Playwright đạt trong bản ghi lịch sử của repo, cùng ảnh demo trong `docs/evidence/`. Các form đã được sửa nhãn truy cập sau lượt E2E đầu.
- Artifacts của mỗi lượt kiểm thử mới nằm trong `source/test-results/` và `source/playwright-report/`.
- Dependency audit lúc triển khai ban đầu (báo cáo 2026-11-08) ghi nhận 0 vulnerabilities sau cập nhật Nodemailer và Sharp.
- Audit Batch 08 ghi nhận hai mục High từ Sharp `0.34.5` trong chuỗi frontend build/dev. Browser entrypoint loại native Sharp. Backend upload dùng Sharp `0.35.5` và audit riêng tại checkpoint đó ghi 0 findings.

## Giới hạn thực tế

- **Phạm vi demo.** Checkout dùng sandbox nội bộ. Mailpit phục vụ OTP, password recovery và email đơn hàng. Demo catalog dùng giá, thông số và ảnh minh họa học thuật có ghi nguồn. Dùng cấu hình localhost hoặc LAN kiểm soát với `APP_BASE_URL` khớp chính xác origin. Hosting công khai cần HTTPS, credentials riêng và tắt seed demo trên DB mới.
- **Đã ghi nhận.** Rating có thể gửi request mới sau khi rời sản phẩm và quay lại. SMTP có thể gửi lại nếu provider đã nhận thư nhưng worker dừng trước khi ghi trạng thái sent. Audit khi nghiệm thu ghi ba package mức High trong chuỗi build/dev AI, gồm `@huggingface/transformers`/`sharp` và `tar` qua `onnxruntime-node`. Các package build này không chạy trong frontend Nginx runtime. Audit npm ngày 05/12/2026 ghi nhận 3 mục High trong graph build/dev, và 0 mục khi audit production của workspace backend. Ranking AI có thể khó phân biệt mô tả gần nhau và chỉ hiểu các ràng buộc đã hỗ trợ. Số đo Elasticsearch trên seed không cho thấy lợi thế tốc độ so với SQL trực tiếp.
- **Chưa xác minh.** Google consent/callback với tài khoản thật, external SMTP, Safari, Firefox, thiết bị di động vật lý, Windows Telex gốc, tải production và lập chỉ mục bởi search engine. Chromium E2E và mô phỏng composition có phạm vi riêng. Các log lịch sử có thể chứa token cũ nên cần giữ ngoài gói nộp.

## Chuẩn bị gói nộp

Nguồn yêu cầu là đề giảng viên `NodeJS Final Project.pdf`, trang 5–6 và 12–13. Trang 5 cho phép dùng Docker Compose. Trang 12 mô tả trường public URL của `Rubrik.docx`. Với phương án Compose, điền thông tin chạy localhost và hỏi giảng viên cách ghi trường này nếu mẫu yêu cầu. Giữ thông tin đăng nhập demo trong phạm vi chấm.

- **Đã chuẩn bị source và tài liệu** — `source/`, `Readme.txt`, tài liệu `docs/` và bốn hướng dẫn `Bonus/` đã có trong thư mục nộp. Bản build cách ly chạy trên DB mới và áp dụng đủ sáu migration. Giai đoạn nộp bài còn bước kiểm tra ZIP trên máy sạch.
- **Có tài liệu và một phần bằng chứng** — Bốn hướng dẫn `Bonus/`, hai ảnh scaling được track, các capture CI/AI cục bộ và metadata CI đã lưu. Duyệt quyền hiển thị, checkpoint và dữ liệu nhạy cảm của từng ảnh. Bổ sung capture còn thiếu theo các guide từ sự kiện thực. Ghi các Bonus có bằng chứng vào README, tự đánh giá và video.
- **Lịch sử teamwork chưa đạt tiêu chí** — Repo quan sát được có commit từ 09/11 đến 04/12/2026, cách nhau 25 ngày. Dữ liệu từng tuần cũng thấp hơn mức hai commit cho mỗi thành viên mỗi tuần. Cần ảnh GitHub Insights thật trong `git/` và đối chiếu tài khoản với danh sách MSSV. Giữ nguyên lịch sử thực tế.
- **Chờ xác nhận mẫu chính thức** — Đối chiếu tệp `Rubrik.docx` tìm thấy với mẫu giảng viên phát, tự đánh giá theo bằng chứng, điền cách truy cập và các tài khoản chấm. Báo cáo chương 1–3 là tài liệu riêng.
- **Chờ video cuối** — Giữ footage cảnh 01–28 cùng nhãn checkpoint ban đầu. Duyệt và hoàn tất cảnh 29–35 theo [walkthrough](DEMO_WALKTHROUGH.md#cảnh-2935--điều-chỉnh-cho-checkpoint-cuối). Xuất `demo.mp4` tối thiểu 1080p, âm thanh rõ, trình diễn đủ tính năng đã tự đánh giá. Chưa xác minh file video tổng hợp, độ phân giải hoặc audio.
- **Chờ quy cách nộp** — Chốt MSSV, họ tên, thứ tự thành viên và lịch e-learning theo thông báo lớp. Với hai thành viên, đề dùng folder `id1_fullname1_id2_fullname2` và ZIP cùng tên. Nếu có thành viên thứ ba, xác nhận cách viết với giảng viên. Đại diện nhóm nộp trên e-learning.

Gom các mục sau trong một folder mang tên nộp bài.

```text
id1_fullname1_id2_fullname2/
  Readme.txt
  Rubrik.docx
  demo.mp4
  source/
  docs/
  git/
  Bonus/
  .github/workflows/ci-cd.yml   (tùy chọn để đối chiếu CI từ bản trích)
```

Dùng thư mục nộp đã đồng bộ cho bản ZIP để giữ sửa lỗi timeline. Giữ đủ `source/`, kể cả `.env.example`, `.dockerignore`, lockfiles, Dockerfiles, Compose, media và notice giấy phép. Thêm đúng hồ sơ nộp và bằng chứng đã duyệt ở giai đoạn tiếp theo. Giữ `docs/` để link trong README và các Bonus hoạt động. Dùng chính xác tên thư mục gốc và đuôi `.zip` theo hướng dẫn nộp.

Kiểm tra danh sách file sau khi nén. Loại `.git`, `source/.env`, credential files, `node_modules`, `dist`, test reports/logs thô, worktrees, Docker data/backups, model cache và file riêng của chủ dự án khỏi staging. Chỉ đưa ảnh và log tóm tắt đã rà soát vào gói. Danh mục `source/` đợt này có 136 tệp, kể cả README và test, trùng tập đường dẫn của baseline. Sau khi giải nén vào thư mục sạch, chạy hướng dẫn root README, kiểm tra health, đăng nhập demo, Mailpit, ảnh và luồng mua với sandbox. Mở lại `Rubrik.docx` và video từ ZIP trước khi nộp.
