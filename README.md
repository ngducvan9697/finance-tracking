# Tài chính – APK độc lập (Capacitor + SQLite)

Toàn bộ app nằm trong APK, dữ liệu lưu bằng SQLite trên máy (không cần website/server).

## Build APK bằng GitHub (không cần Android Studio)
1. Tạo repo GitHub mới (Private cũng được), upload TOÀN BỘ nội dung thư mục này
   (nhớ có thư mục ẩn `.github` và file `android/app/taichinh-debug.keystore`).
2. Tab **Actions** > **Build APK** > **Run workflow** (hoặc tự chạy khi push).
3. Chờ ~5-8 phút, mở lần chạy xong, kéo xuống **Artifacts**, tải `tai-chinh-apk` (zip chứa `app-debug.apk`).
4. Chép APK sang điện thoại và cài.

## Cài đè bản mới (giữ dữ liệu)
APK được ký bằng keystore cố định `android/app/taichinh-debug.keystore` (đã commit trong repo),
nên mọi lần build đều cùng chữ ký và cài đè lên bản cũ được, dữ liệu SQLite vẫn giữ.
Đừng xóa/đổi file keystore này, nếu không lần sau sẽ phải gỡ app và mất dữ liệu.

Nếu bạn đã cài một bản APK build từ project cũ (chưa có keystore cố định): bản mới sẽ KHÔNG cài đè được.
Hãy bấm **Sao lưu** trong app cũ để xuất JSON, gỡ app, cài bản mới, rồi **Khôi phục** từ file JSON.

## Dữ liệu
- SQLite database `taichinh`: các bảng accounts, loans, installments (lịch trả), incomes, subscriptions, savings, meta.
- Lần đầu mở: nếu có dữ liệu cũ trong localStorage (bản trước) thì tự chuyển sang SQLite, không thì tạo dữ liệu mẫu.
- Vẫn nên **Sao lưu JSON** định kỳ.

## Sửa app
Sửa `docs/index.html` (thư mục `docs/` cũng là bản web trên GitHub Pages), đẩy lên GitHub là Actions build lại APK.
CSS Tailwind được build từ `docs/index.html`: sau khi thêm/sửa class, chạy
`cd tools/tailwind && npm install && npm run build` (ghi ra `docs/assets/tailwind.css`).

Kiểm thử tự động: `cd tests && npm install && npm test` (cần Node 22+). GitHub chạy bộ này trước mỗi lần dựng APK, có lỗi thì dừng, không dựng.
Mỗi lỗi sửa xong thêm một kịch bản vào `tests/kich-ban.test.js`.

## Bản thử và bản chính
- Nhánh `thu`: dựng APK thử "Tài chính (thử)" (`com.taichinh.app.thu`), cài song song với bản chính, dữ liệu riêng. File ở nhánh `apk-thu`.
- Nhánh `main`: dựng APK chính và đưa lên Releases với số `v1.0.<lượt dựng>`. App Android đọc Releases để báo có bản mới; app web tự nhận ra khi trang đổi.

Tính năng bảo mật/nhắc nhở: khóa PIN (không mã hóa dữ liệu, quên PIN thì phải xóa dữ liệu trên máy rồi nhập lại từ file sao lưu), sổ cái giao dịch (tối đa 3000 dòng gần nhất), nhắc đến hạn bằng thông báo cục bộ (chỉ trong app Android, 8:00 ngày đến hạn và 1 ngày trước).

## An toàn dữ liệu
- Nhập file JSON được kiểm tra trước; app tự giữ 5 bản hằng ngày và 4 bản trước các lần nhập, xóa (Sao lưu > Khôi phục bản cũ).
- Nếu SQLite không mở được, app dừng và hỏi, không tự ghi sang bộ nhớ tạm.
- `versionCode` của APK tự tăng theo số lần chạy CI.
