# 05. Kết quả kiểm tra luồng (2026-12-29)

## 1. Kết luận

Phần lõi chạy đúng: nộp đơn, chấm phỏng vấn, kết nạp, tạo tài khoản, giao việc, báo xong và phân quyền. Lỗi tập trung ở **phỏng vấn nhiều vòng, nhiều phòng** và **báo kết quả cho ứng viên**. Nên xử lý L01–L04 trước đợt tuyển kế tiếp.

## 2. Đã kiểm tra bằng gì

| Cách kiểm tra | Kết quả |
|---|---|
| Test tự động của code (`npm test`) | 144/144 đạt |
| Test database (`supabase test db`) | 1120/1120 đạt |
| Kiểm tra kiểu dữ liệu, build production | Đạt |
| ESLint (kiểm tra quy ước code) | 16 lỗi, 9 cảnh báo; chủ yếu là nợ kỹ thuật đã biết |
| Chạy web thật trên máy local, 4 tài khoản, 16 trang mỗi tài khoản | Không trang nào lỗi; phân quyền đúng |

Không đụng tới database thật.

## 3. Trạng thái từng luồng

| Luồng | Kết quả |
|---|---|
| Nộp đơn, chặn trùng email | Chạy đúng |
| Chọn ca phỏng vấn | Lỗi khi có hai phòng cùng giờ hoặc có ca vòng 2 |
| Phỏng vấn vòng 1, ghi điểm | Chạy đúng; không đổi ca, điểm danh được |
| Phỏng vấn vòng 2 | Không dùng được với người đã chọn ca trong đơn |
| Kết nạp, tạo tài khoản | Chạy đúng; lỗi với hồ sơ cũ bị khóa |
| Báo kết quả cho ứng viên | Làm tay, dễ gửi nhầm |
| Nhiệm kỳ | Đúng theo test database; chưa bấm tay |
| Giao việc, báo xong, đóng góp | Chạy đúng; không sửa được việc đã giao |
| Phân quyền | Đúng với cả 4 vai trò |
| Google, Gmail, Facebook thật | **Chưa kiểm chứng** |

## 4. Lỗi và khoảng trống

*Đã tái hiện* là đã thấy lỗi khi chạy. *Đọc code* là suy ra từ code, chưa chạy tới.

> Cập nhật 2026-12-30: đã xử lý ở nhánh `feat/admin-redesign`, **chưa lên production**. Bảng dưới giữ mô tả lỗi gốc.
> - **Đã sửa:** L01, L02, L03, L04, L06, L08, L10, L11, L12, L13, L14.
> - **Sửa một phần:** L07 chỉ cảnh báo, không tự mở khóa. L05 bỏ câu hứa gửi mail, chưa có cách báo tự động. L09 mới ghi lưu ý trong hướng dẫn.

| Mã | Mức | Vấn đề và ảnh hưởng | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| L01 | Cao | Không xếp được vòng 2: người đã chọn ca trong đơn không hiện ở ô "Thêm vào ca" của ca khác. | Đã tái hiện | Bỏ điều kiện lọc theo ca đã chọn ở [InterviewsManager.tsx](../../src/components/admin/recruitment/InterviewsManager.tsx) |
| L02 | Cao | Đơn hiện cả ca vòng 2. Người mới nộp chọn được và vào thẳng vòng 2. | Đã tái hiện | Chỉ đưa ca vòng 1 ra biểu mẫu; chặn thêm trong hàm nộp đơn ở database |
| L03 | Cao | Hai phòng cùng giờ bị gộp thành một lựa chọn. Phòng B đầy thì báo hết chỗ dù phòng A còn 5 chỗ. | Đã tái hiện | Hiện từng ca kèm địa điểm, ẩn ca đầy; ở [ApplyForm.tsx](../../src/components/ApplyForm.tsx) |
| L04 | Trung bình | Không đổi ca, gỡ khỏi ca hay điểm danh được. Người vắng vẫn giữ chỗ. Database đã có sẵn trạng thái. | Đã xem màn hình | Thêm ô trạng thái tham dự và nút gỡ khỏi ca |
| L05 | Trung bình | Đơn hứa gửi kết quả qua mail nhưng không có mail tự động. Có mã tra cứu trong database nhưng không hiện cho ứng viên. | Đã xem màn hình, đọc code | Chọn một: trang tra cứu bằng mã, hoặc mail tự động |
| L06 | Trung bình | Lấy người nhận từ đơn không lọc được Đạt/Không đạt, dễ gửi nhầm kết quả. Người nộp hai vị trí chỉ còn một dòng. | Đọc code | Thêm bộ lọc trạng thái khi import đơn vào Gửi mail |
| L07 | Trung bình | Kết nạp người có hồ sơ cũ bị khóa: báo "Đã kết nạp" nhưng hồ sơ vẫn khóa. | Đã tái hiện | Mở khóa khi kết nạp, hoặc cảnh báo (cần CLB chọn) |
| L08 | Trung bình | Trang Biểu mẫu ghi hệ thống tự thêm họ tên, email nếu mẫu thiếu, nhưng không thêm. Đơn thiếu email thì không chặn trùng, không báo kết quả được. | Đã tái hiện | Thêm hai trường này trong hàm tạo biểu mẫu |
| L09 | Trung bình | Kết nối Gmail dùng chung bước đăng nhập, nên chọn Gmail khác tài khoản đang dùng có thể đổi phiên đăng nhập. | Đọc code | Trước mắt ghi rõ trong hướng dẫn; về sau tách riêng bước xin quyền |
| L10 | Thấp | Không sửa được hạn, nội dung việc đã giao; phải xóa và giao lại. | Đọc code | Thêm nút Sửa việc; database đã hỗ trợ |
| L11 | Thấp | Người chỉ có quyền Gửi mail, thiếu quyền Tuyển, thấy 0 đơn mà không có giải thích. | Đọc code | Hiện thông báo thiếu quyền |
| L12 | Thấp | Đợt quá hạn vẫn ghi "Đang mở" ở trang quản trị. | Đọc code | Thêm nhãn "Đã quá hạn" |
| L13 | Thấp | Lưu danh sách nhiệm kỳ gồm nhiều bước; đứt giữa chừng có thể lưu thiếu. Chỉ ảnh hưởng bản nháp. | Đọc code | Gộp thành một hàm database |
| L14 | Thấp | Hướng dẫn sử dụng còn tên menu cũ ("Quản lý tuyển gen", "Quản lí ban"). | Đã đối chiếu menu | Sửa tên theo menu hiện tại |

## 5. Cách tránh lỗi khi bản sửa chưa lên production

- **Phỏng vấn nhiều phòng:** đặt giờ các ca lệch nhau vài phút để không bị gộp.
- **Vòng 2:** chỉ tạo ca vòng 2 sau khi đóng đợt tuyển. L01 vẫn còn, nên theo dõi vòng 2 ngoài hệ thống.
- **Gửi kết quả:** dùng file Excel người nhận riêng cho nhóm Đạt và Không đạt, không import thẳng từ đơn.
- **Mẫu biểu mẫu:** luôn có câu họ tên và email trước khi tạo biểu mẫu.
- **Người cũ quay lại:** sau khi kết nạp, mở mục Thành viên để kích hoạt lại hồ sơ.

## 6. Còn chưa kiểm chứng

Đăng nhập Google vào tài khoản tạo sẵn; gửi và nhắc mail thật; bookmarklet trên Facebook thật; tác vụ 8 giờ sáng trên production; giao diện điện thoại; sự kiện và khung avatar (chưa bấm tay lần này).
