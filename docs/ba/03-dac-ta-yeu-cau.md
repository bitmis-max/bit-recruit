# 03. Đặc tả yêu cầu

Cột **Tình trạng**: *Đạt* là đã chạy thử hoặc có test tự động; *Đọc code* là có trong code nhưng chưa chạy thử lần này; *Thiếu* là chưa đúng hoặc chưa trọn, kèm mã lỗi ở [tài liệu 05](05-ket-qua-kiem-tra-luong.md).

## 1. Yêu cầu chức năng

### Tuyển thành viên

| Mã | Yêu cầu | Quy tắc | Tình trạng |
|---|---|---|---|
| FR-01 | Khách xem các vị trí đang tuyển | BR-01 | Đạt |
| FR-02 | Ứng viên nộp đơn không cần tài khoản | BR-01, 02, 03 | Đạt |
| FR-03 | Ứng viên chọn ca phỏng vấn khi nộp | BR-04, 05 | Đã sửa ở nhánh `feat/admin-redesign` (L02, L03) |
| FR-04 | Quản lý đợt tuyển và vị trí | BR-06 | Đọc code |
| FR-05 | Tạo biểu mẫu từ mẫu, chỉnh câu hỏi | BR-06, 07 | Đã sửa ở nhánh `feat/admin-redesign` (L08) |
| FR-06 | Tạo, sửa, xóa ca; gán người hỗ trợ | BR-05, 08 | Đọc code |
| FR-07 | Xếp ứng viên vào ca của mọi vòng | BR-05 | Đã sửa ở nhánh `feat/admin-redesign` (L01) |
| FR-08 | Đổi ca, gỡ khỏi ca, điểm danh phỏng vấn | – | Đã sửa ở nhánh `feat/admin-redesign` (L04) |
| FR-09 | Ghi kết quả, điểm, ghi chú phỏng vấn | BR-09 | Đạt |
| FR-10 | Xem, tìm đơn và đổi trạng thái đơn | BR-10 | Đạt |
| FR-11 | Kết nạp nhiều đơn một lần | BR-10, 11 | Đã sửa ở nhánh `feat/admin-redesign`: có cảnh báo (L07) |
| FR-12 | Import đơn từ Excel/CSV | BR-12 | Đạt (test database) |
| FR-13 | Ứng viên biết kết quả đơn | – | Làm tay: Ban tuyển liên hệ; đơn không còn hứa mail tự động (L05) |
| FR-14 | Đơn chia theo phần, nhớ nội dung đang viết trên máy ứng viên 7 ngày | BR-01, 02 | Đợt 10, nhánh `feat/ui-redesign` |
| FR-15 | Kết quả, điểm, ghi chú phỏng vấn tự lưu khi nhập | BR-09 | Đợt 10, nhánh `feat/ui-redesign` |

### Thành viên và tổ chức

| Mã | Yêu cầu | Quy tắc | Tình trạng |
|---|---|---|---|
| FR-20 | Quản lý hồ sơ, tạm khóa thành viên | BR-20, 21 | Đọc code |
| FR-21 | Một người thuộc nhiều ban, có một ban chính | BR-22 | Đạt (test database) |
| FR-22 | Import thành viên từ Excel | BR-23 | Đạt (test database) |
| FR-23 | Tạo, gán, gỡ tài khoản; tạo hàng loạt | BR-24, 25 | Đạt (đã chạy tạo một tài khoản) |
| FR-24 | Quản lý ban | BR-26 | Đọc code |
| FR-25 | Soạn và kích hoạt nhiệm kỳ | BR-27, 28 | Đạt (test database) |
| FR-26 | Đăng nhập Google, vào đúng trang theo vai trò | BR-24 | Điều hướng đạt; đăng nhập Google chưa thử |

### Hoạt động và truyền thông

| Mã | Yêu cầu | Quy tắc | Tình trạng |
|---|---|---|---|
| FR-30 | Giao việc cho người, ban, cả CLB | BR-30, 31 | Đạt |
| FR-31 | Sửa hạn, nội dung việc đã giao | – | Đã sửa ở nhánh `feat/admin-redesign` (L10) |
| FR-32 | Thành viên xem và báo xong việc | BR-32 | Đạt |
| FR-33 | Nhắc việc tự động và nhắc ngay | BR-33, 34 | Logic có test; gửi thật chưa thử |
| FR-34 | Xem bảng đóng góp | BR-35 | Đạt (test database) |
| FR-35 | Tìm nhanh mục quản trị, thành viên, đơn (Ctrl+K); chỉ trong phần người dùng có quyền | – | Đợt 10, nhánh `feat/ui-redesign` |
| FR-40 | Quản lý sự kiện công khai | BR-40 | Đọc code |
| FR-41 | Gửi mail hàng loạt có biến, đính kèm | BR-41 | L06 đã sửa ở nhánh `feat/admin-redesign`; L09 mới có lưu ý trong hướng dẫn; gửi thật chưa thử |
| FR-42 | Đối chiếu tương tác Facebook | BR-42 | Logic có test; Facebook thật chưa thử |
| FR-43 | Tạo và dùng khung avatar | BR-40 | Đọc code |
| FR-44 | Sửa thông tin liên hệ ở chân trang (hotline, người phụ trách, địa chỉ, email) | – | Đạt (đã sửa thử trên máy, chân trang đổi ngay) |

## 2. Quy tắc nghiệp vụ

### Tuyển

| Mã | Quy tắc |
|---|---|
| BR-01 | Chỉ nhận đơn khi đợt "Đang mở", trong khoảng ngày (nếu có đặt) và vị trí đã có biểu mẫu. |
| BR-02 | Một email chỉ nộp một đơn cho mỗi vị trí; được nộp nhiều vị trí. |
| BR-03 | Một đơn tối đa 200 câu trả lời và 100 KB. Mỗi địa chỉ mạng tối đa 100 đơn trong 10 phút. |
| BR-04 | Vị trí có ca vòng 1 chưa kết thúc và còn chỗ thì ứng viên bắt buộc chọn ca. Không chọn được ca vòng sau. |
| BR-05 | Không xếp quá sức chứa. Chỗ đã dùng gồm người "đã xếp" và "đã tham dự". Để trống sức chứa là không giới hạn. |
| BR-06 | Không xóa đợt, vị trí, biểu mẫu, câu hỏi đã có đơn hoặc câu trả lời. |
| BR-07 | Mỗi vị trí có một biểu mẫu, là bản sao của mẫu. Sửa mẫu không ảnh hưởng biểu mẫu đã tạo. |
| BR-08 | Người hỗ trợ phải thuộc ban của vị trí. Chỉ xóa được ca trống. |
| BR-09 | Điểm từ 0 đến 99,99. Kết quả phỏng vấn không tự đổi trạng thái đơn. |
| BR-10 | Chỉ kết nạp đơn "Đạt" chưa kết nạp. Đơn đã kết nạp bị khóa trạng thái trên giao diện. |
| BR-11 | Trùng MSSV hoặc email thì gắn vào hồ sơ cũ và thêm ban, không tạo người mới. |
| BR-12 | Import đơn tối đa 5 MB, 2.000 dòng, 100 câu hỏi, 20.000 ô. Lỗi thì không lưu dòng nào. |

### Thành viên

| Mã | Quy tắc |
|---|---|
| BR-20 | Người đã có lịch sử việc hoặc hỗ trợ phỏng vấn không xóa được, phải tạm khóa. |
| BR-21 | Người bị khóa không vào được trang quản trị và không được giao việc. |
| BR-22 | Phạm vi của Ban chủ chốt tính theo ban chính của người đó. |
| BR-23 | Import thành viên tối đa 1.000 dòng, ghép theo MSSV rồi email. Ô trống không ghi đè; chỉ thêm ban, không gỡ; không đổi vai trò, quyền, tài khoản. |
| BR-24 | Không tự đăng ký. Tạo tài khoản không gửi mail; người dùng đăng nhập Google bằng đúng email. Tạo hàng loạt tối đa 200. |
| BR-25 | Chỉ Chủ nhiệm sửa tài khoản của Ban chủ nhiệm, Ban chủ chốt và đổi email đăng nhập. |
| BR-26 | Không xóa ban còn thành viên, vị trí tuyển hoặc việc đang mở. |
| BR-27 | Nhiệm kỳ phải có đúng một Chủ nhiệm, đang hoạt động và có tài khoản. CLB luôn còn một Chủ nhiệm. |
| BR-28 | Khi kích hoạt, người không có trong danh sách trở thành Thành viên. |

### Việc, đóng góp, truyền thông

| Mã | Quy tắc |
|---|---|
| BR-30 | Tiêu đề 1–200 ký tự, hạn ở tương lai khi giao. Việc tương tác phải có link Facebook. Sửa được tiêu đề, mô tả, hạn, link; đổi hạn thì nhắc lại từ đầu. |
| BR-31 | Ban chủ chốt chỉ giao trong ban mình. Giao cả CLB: Ban chủ nhiệm, hoặc người có quyền Đối chiếu Facebook với việc tương tác/avatar. |
| BR-32 | Thành viên chỉ đổi việc của mình giữa Đang chờ và Đã xong. |
| BR-33 | Nhắc tự động: một lần khi còn tối đa 36 giờ, một lần khi quá hạn chưa tới 7 ngày. Nhiều việc gộp một mail. |
| BR-34 | Nhắc ngay bỏ qua người vừa được nhắc trong 10 phút. |
| BR-35 | Tỉ lệ hoàn thành = (đúng hạn + trễ) / (được giao − đang chờ). Nhãn "Cần nhắc nhở" khi có từ 3 việc tới hạn và tỉ lệ dưới 50%. Mặc định tính 90 ngày. Việc đã đóng không tính lỗi cho người còn chờ. |
| BR-40 | Ảnh JPG/PNG/WebP: ảnh sự kiện tối đa 4 MB, ảnh ban tối đa 5 MB. Ảnh đính kèm mail tối đa 2 MB. Khung avatar: PNG vuông 400–2048 px, tối đa 2 MB. |
| BR-41 | Mail đi từ Gmail của người gửi. Đính kèm tối đa 20 MB mỗi thư. |
| BR-42 | Kết quả quét Facebook chỉ là gợi ý; người phụ trách phải xác nhận. |

## 3. Yêu cầu phi chức năng

| Mã | Yêu cầu | Tình trạng |
|---|---|---|
| NFR-01 | Khách và thành viên thường không đọc được dữ liệu ứng viên | Đạt: thử trực tiếp vào database local |
| NFR-02 | Quyền được kiểm tra ở máy chủ và database, không chỉ ở giao diện | Đạt: 6 API quản trị trả 403 với thành viên thường |
| NFR-03 | Khóa máy chủ, quyền Gmail không ra trình duyệt; quyền Gmail lưu mã hóa | Đạt với bảng Gmail; mã hóa: đọc code |
| NFR-04 | Tác vụ hẹn giờ từ chối khi thiếu khóa bí mật | Đạt phần chưa cấu hình (trả 503) |
| NFR-05 | Giao diện và thông báo lỗi bằng tiếng Việt, giờ Việt Nam | Đạt ở các màn đã thử |
| NFR-06 | Dùng được ở màn hình điện thoại | Đạt ở nhánh: các trang quản trị không tràn ở 375px (trình duyệt giả lập); chưa thử điện thoại thật |
| NFR-07 | Chống nộp đơn rác hàng loạt | Đã sửa ở nhánh `feat/admin-redesign`: giới hạn 100 đơn/10 phút/mạng; chưa có captcha |
| NFR-08 | Thư viện không có lỗ hổng nghiêm trọng | Đã sửa ở nhánh `feat/admin-redesign`: `xlsx` 0.20.3. Còn cảnh báo ở `nodemailer`, phần có lỗi không được dùng |
| NFR-09 | Có sao lưu và quy định thời gian giữ dữ liệu cá nhân | Chưa có quy định |
