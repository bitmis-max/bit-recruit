# 02. Quy trình nghiệp vụ

Sơ đồ viết bằng Mermaid, GitHub hiển thị trực tiếp. Mỗi quy trình mô tả đúng hệ thống hiện tại; chỗ chưa chạy trọn được dẫn mã lỗi `L` ở [tài liệu 05](05-ket-qua-kiem-tra-luong.md).

## Toàn cảnh

```mermaid
flowchart LR
  A[Nhiệm kỳ và quyền] --> B[Tuyển thành viên]
  B --> C[Kết nạp]
  C --> D[Tạo tài khoản]
  D --> E[Giao việc]
  E --> F[Bảng đóng góp]
  F --> A
```

## QT1. Tuyển thành viên

```mermaid
flowchart TD
  subgraph CLB
    A[Soạn mẫu câu hỏi] --> B[Tạo đợt tuyển nháp]
    B --> C[Thêm vị trí, tạo biểu mẫu]
    C --> D[Tạo ca phỏng vấn]
    D --> E[Chuyển đợt sang Đang mở]
    J[Xem đơn] --> K[Phỏng vấn, ghi kết quả và điểm]
    K --> L{Quyết định}
    L -->|Đạt| M[Đổi đơn sang Đạt]
    L -->|Không đạt| N[Đổi đơn sang Không đạt]
    M --> O[Kết nạp]
    O --> P[Tạo tài khoản]
    M & N --> Q[Gửi mail kết quả bằng tay]
  end
  subgraph Ứng viên
    F[Chọn vị trí, điền đơn, chọn ca] --> G{Hợp lệ?}
    G -->|Không| F
    G -->|Có| H[Đơn Mới nộp, giữ chỗ trong ca]
  end
  E --> F
  H --> J
```

- Kết quả phỏng vấn "Đạt" **không** tự đổi trạng thái đơn. Người phụ trách phải đổi tay ở mục Đơn ứng tuyển.
- Đơn từ nguồn khác (Google Form) đưa vào bằng Import Excel.
- Biểu mẫu chỉ hiện ca vòng 1 còn chỗ; vòng sau do Ban tuyển xếp ở mục Phỏng vấn.
- Báo kết quả vẫn làm tay: lọc đơn theo trạng thái rồi gửi mail. Hệ thống không tự gửi (L05).

**Trạng thái đợt tuyển**

```mermaid
stateDiagram-v2
  [*] --> Nháp
  Nháp --> ĐangMở: mở tuyển
  ĐangMở --> ĐãĐóng: hết hạn, đóng tay
  ĐãĐóng --> HoànTất: xong kết quả
```

Sơ đồ là trình tự nên dùng; hệ thống cho chọn trạng thái bất kỳ. Quá ngày kết thúc, đợt ngừng nhận đơn và hiện nhãn "Đã quá hạn", nhưng trạng thái lưu vẫn là "Đang mở" đến khi có người đổi.

**Trạng thái đơn**

```mermaid
stateDiagram-v2
  [*] --> MớiNộp
  MớiNộp --> ĐangXét
  ĐangXét --> PhỏngVấn
  PhỏngVấn --> Đạt
  PhỏngVấn --> KhôngĐạt
  MớiNộp --> ĐãRút
  Đạt --> ĐãKếtNạp: kết nạp, khóa trạng thái
```

Hệ thống không ép thứ tự này: có thể chuyển thẳng "Mới nộp" sang "Đạt". "Đã kết nạp" là dấu trên đơn "Đạt", không phải trạng thái riêng. Ứng viên không tự rút đơn được.

## QT2. Kết nạp và cấp tài khoản

```mermaid
flowchart TD
  A[Chọn các đơn Đạt] --> B{Trùng MSSV hoặc email với thành viên?}
  B -->|Không| C[Tạo thành viên mới, gắn ban]
  B -->|Có| D[Gắn vào hồ sơ cũ, thêm ban]
  C & D --> E[Khóa trạng thái đơn]
  E --> F[Tạo tài khoản theo email]
  F --> G[Báo thành viên đăng nhập bằng Google]
```

Hệ thống không gửi mail khi tạo tài khoản, nên bước cuối phải tự làm. Hồ sơ cũ đang bị khóa vẫn bị khóa sau khi kết nạp; hệ thống báo số người này để mở tay ở mục Thành viên (L07).

## QT3. Đổi nhiệm kỳ

```mermaid
flowchart TD
  A[Chủ nhiệm tạo nhiệm kỳ nháp] --> B[Chọn Ban chủ nhiệm, Ban chủ chốt, quyền]
  B --> C[Chọn đúng một Chủ nhiệm mới]
  C --> D{Đang hoạt động và có tài khoản?}
  D -->|Không| C
  D -->|Có| E[Kích hoạt]
  E --> F[Nhiệm kỳ cũ kết thúc]
  E --> G[Vai trò cả CLB đổi theo danh sách]
  G --> H[Người ngoài danh sách thành Thành viên]
```

Trạng thái: Nháp → Đang chạy → Đã kết thúc. Sau khi kích hoạt, chỉ Chủ nhiệm mới đổi được vai trò và quyền. Cần kiểm tra lại Gmail gửi nhắc việc nếu người cũ hết quyền.

## QT4. Giao việc và nhắc hạn

```mermaid
sequenceDiagram
  actor Q as Người giao
  participant H as Hệ thống
  actor T as Thành viên
  Q->>H: Giao việc, hạn, người hoặc ban
  H-->>T: Hiện ở /me
  H-->>T: 8 giờ sáng: mail nhắc nếu còn tối đa 36 giờ
  T->>H: Đánh dấu đã xong
  H-->>T: Mail báo quá hạn nếu chưa xong (trong 7 ngày)
  Q->>H: Sửa trạng thái, ghi chú, đóng việc
  H-->>Q: Cập nhật bảng đóng góp
```

- Mail chỉ gửi khi đã chọn Gmail gửi nhắc và người nhận có email.
- Trạng thái người nhận: Đang chờ → Đã xong. Người quản lý có thể đặt Bỏ lỡ; thành viên không tự đổi lại được.
- Trạng thái việc: Đang mở ↔ Đã đóng.

## QT5. Đối chiếu Facebook

```mermaid
flowchart LR
  A[Giao việc kèm link bài] --> B[Mở bài trên Facebook]
  B --> C[Bấm bookmarklet để quét]
  C --> D[Web so tên với thành viên]
  D --> E[Người phụ trách tick xác nhận]
  E --> F[Cập nhật trạng thái việc]
```

Hệ thống không tự chốt; người phụ trách luôn xác nhận. Tài khoản đã gắn được nhớ cho lần sau. Nhận diện khung avatar đang là tính năng thử nghiệm.

## QT6. Gửi mail hàng loạt

Kết nối Gmail → chọn người nhận (file Excel/CSV hoặc đơn ứng tuyển) → soạn thư có biến → xem trước → gửi → xem tiến độ. Hệ thống thử lại tối đa 2 lần mỗi thư và dừng sau 5 lỗi liên tiếp. Trước khi gửi thư kết quả, đọc L06.
