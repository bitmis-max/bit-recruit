# 01. Tổng quan và phạm vi

## 1. Bài toán

CLB cần tuyển thành viên theo đợt, giữ danh sách thành viên qua các nhiệm kỳ, giao việc và biết ai có tham gia. Web gom các việc này vào một chỗ, thay cho việc nối nhiều biểu mẫu và bảng tính.

| Mục tiêu | Hệ thống hỗ trợ bằng | Cách đo đề xuất |
|---|---|---|
| Tuyển thành viên trọn quy trình | Đợt tuyển, đơn, phỏng vấn, kết nạp | Số ngày từ lúc nộp đơn đến khi có kết quả |
| Dữ liệu thành viên thống nhất | Hồ sơ, ban, import Excel | Tỉ lệ thành viên có đủ email, MSSV, ban |
| Bàn giao nhiệm kỳ gọn | Nhiệm kỳ nháp rồi kích hoạt một lần | Số quyền phải sửa tay sau khi kích hoạt |
| Việc được làm đúng hạn | Giao việc, nhắc qua mail, bảng đóng góp | Tỉ lệ hoàn thành đúng hạn |
| Theo dõi truyền thông | Đối chiếu Facebook, khung avatar | Tỉ lệ thành viên tham gia mỗi bài |

> Chưa có con số mục tiêu. Ban chủ nhiệm cần chốt khi bắt đầu một đợt tuyển hoặc nhiệm kỳ.

## 2. Người dùng

| Vai trò | Là ai | Cần gì |
|---|---|---|
| Ứng viên | Sinh viên nộp đơn, không có tài khoản | Nộp đơn nhanh, chọn giờ phỏng vấn, biết kết quả |
| Thành viên | Thành viên chính thức | Biết việc của mình, báo đã xong |
| Ban chủ chốt | Trưởng, phó ban | Làm phần việc được cấp quyền, quản lý ban mình |
| Ban chủ nhiệm | Chủ nhiệm và phó chủ nhiệm | Vận hành toàn CLB |
| Chủ nhiệm | Đúng một người trong Ban chủ nhiệm | Đổi nhiệm kỳ, vai trò, quyền |
| Bộ hẹn giờ | Chạy tự động 8 giờ sáng mỗi ngày | Gửi mail nhắc việc |

## 3. Ma trận quyền

✔ được làm; ◐ được làm trong giới hạn ghi kèm; – không được.

| Chức năng | Ứng viên | Thành viên | Ban chủ chốt | Ban chủ nhiệm | Chủ nhiệm |
|---|:-:|:-:|---|:-:|:-:|
| Xem trang công khai, nộp đơn, dùng khung avatar | ✔ | ✔ | ✔ | ✔ | ✔ |
| Xem hồ sơ và việc của mình (`/me`) | – | ✔ | ✔ | ✔ | ✔ |
| Đợt tuyển, đơn, phỏng vấn, biểu mẫu, kết nạp | – | – | ◐ quyền Tuyển thành viên | ✔ | ✔ |
| Thành viên, tài khoản, ban | – | – | ◐ quyền Quản lý thành viên | ✔ | ✔ |
| Sửa tài khoản của Ban chủ nhiệm, Ban chủ chốt | – | – | – | – | ✔ |
| Đổi vai trò, cấp quyền, email đăng nhập | – | – | – | – | ✔ |
| Xem nhiệm kỳ | – | – | ✔ | ✔ | ✔ |
| Tạo, sửa, kích hoạt nhiệm kỳ | – | – | – | – | ✔ |
| Giao việc, xem đóng góp | – | – | ◐ trong ban chính của mình | ✔ | ✔ |
| Giao việc Facebook/avatar cho cả CLB | – | – | ◐ quyền Đối chiếu Facebook | ✔ | ✔ |
| Sự kiện | – | – | ◐ quyền Quản lý sự kiện | ✔ | ✔ |
| Gửi mail hàng loạt | – | – | ◐ quyền Gửi mail | ✔ | ✔ |
| Đối chiếu Facebook, khung avatar | – | – | ◐ quyền Đối chiếu Facebook | ✔ | ✔ |

Quyền được kiểm tra ở cả giao diện, máy chủ và database. Ẩn menu không phải lớp bảo vệ duy nhất.

## 4. Phạm vi

**Có trong hệ thống:** các chức năng ở bảng trên và trang giới thiệu, sự kiện công khai.

**Chưa có:** ứng viên tự tra cứu kết quả; mail tự động khi đổi trạng thái đơn; điểm danh sự kiện; thu quỹ; ứng dụng điện thoại; đồng bộ lịch; tự đăng ký tài khoản (chủ ý tắt).

**Nhiều CLB:** database hỗ trợ nhiều CLB, nhưng trang công khai lấy CLB được tạo đầu tiên và mẫu biểu mẫu dùng chung cho mọi CLB. Cần sửa hai điểm này nếu có CLB thứ hai.

## 5. Hệ thống bên ngoài

| Hệ thống | Dùng để | Giới hạn, rủi ro |
|---|---|---|
| Google đăng nhập | Đăng nhập, xin quyền gửi Gmail | Email hồ sơ phải trùng Gmail đăng nhập |
| Gmail | Gửi mail hàng loạt, nhắc việc | Khoảng 500 mail/ngày với Gmail cá nhân; mất quyền nếu người dùng thu hồi |
| Supabase | Database, đăng nhập, lưu ảnh | Gói miễn phí tạm dừng khi ít hoạt động; tác vụ hằng ngày giúp tránh việc này |
| Vercel | Chạy web, hẹn giờ | Tác vụ nhắc việc đang đặt chạy một lần mỗi ngày |
| Facebook | Đọc người tương tác qua bookmarklet | Không dùng API chính thức; Facebook đổi giao diện là có thể hỏng |

## 6. Giả định và câu hỏi cần Ban chủ nhiệm trả lời

Giả định: mỗi thành viên có Gmail riêng; mỗi ứng viên dùng một email cho mỗi vị trí.

1. Ứng viên nhận kết quả bằng cách nào: mail tự động, tra cứu bằng mã, hay gửi tay như hiện tại?
2. CLB có phỏng vấn nhiều vòng và nhiều phòng cùng giờ không? Câu trả lời quyết định mức gấp của L01–L04.
3. Người cũ nghỉ rồi nộp lại, khi đậu có tự động hoạt động lại không?
4. Có gộp "Kết nạp" với "Tạo tài khoản" thành một bước không? (đang là hai bước)
5. Giữ dữ liệu ứng viên không đậu bao lâu? Ai được yêu cầu xóa? Hiện chưa có quy định.
