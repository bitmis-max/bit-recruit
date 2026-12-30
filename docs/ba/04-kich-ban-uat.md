# 04. Kịch bản nghiệm thu (UAT)

Thử trên môi trường local hoặc CLB thử, **không** dùng dữ liệu thật. Kết quả ngày 2026-12-29, dòng ghi "ở nhánh" là thử lại sau khi sửa (đến 30/12): *Đạt*, *Lỗi* (kèm mã), *Chưa chạy*. "Đạt (test)" nghĩa là test tự động đã xác nhận, chưa bấm tay.

**Cần có:** 4 tài khoản (Chủ nhiệm; Ban chủ chốt đủ quyền; Ban chủ chốt chỉ quyền Quản lý thành viên; Thành viên), 1 đợt đang mở, 1 vị trí có biểu mẫu, 2 ca vòng 1 cùng giờ khác phòng, 1 ca vòng 2.

| Mã | Yêu cầu | Các bước | Kết quả mong đợi | 29/12 |
|---|---|---|---|---|
| UAT-01 | FR-02 | Điền đủ đơn, chọn ca, gửi | Báo cảm ơn; đơn "Mới nộp"; có tên trong ca | Đạt |
| UAT-02 | FR-02 | Nộp lại cùng email, cùng vị trí | Báo email đã nộp đơn | Đạt |
| UAT-03 | FR-03 | Phòng B đầy, phòng A cùng giờ còn chỗ; nộp thêm một đơn | Chỉ hiện phòng A; nộp được vào phòng A | Đạt ở nhánh `feat/admin-redesign` (L03) |
| UAT-04 | FR-03 | Mở biểu mẫu khi có ca vòng 2 | Chỉ thấy ca vòng 1 | Đạt ở nhánh `feat/admin-redesign` (L02) |
| UAT-05 | FR-09 | Mở ca, chọn Đạt, nhập 8,5, lưu | Kết quả và điểm được lưu | Đạt |
| UAT-06 | FR-07 | Mở ca vòng 2, tìm người đã chọn ca vòng 1 | Có tên để thêm vào ca | Đạt ở nhánh `feat/admin-redesign` (L01) |
| UAT-07 | FR-08 | Chuyển ứng viên sang ca khác; ghi vắng mặt | Ca cũ trả lại chỗ | Đạt ở nhánh `feat/admin-redesign` (L04) |
| UAT-08 | FR-11 | Đổi đơn sang Đạt, chọn, Kết nạp | Có thành viên mới đúng ban; đơn bị khóa trạng thái | Đạt |
| UAT-09 | FR-11 | Kết nạp người có hồ sơ cũ đang khóa | Hồ sơ hoạt động lại, hoặc có cảnh báo | Đạt (test) ở nhánh `feat/admin-redesign` (L07) |
| UAT-10 | FR-05 | Tạo biểu mẫu từ mẫu không có câu email | Tự thêm họ tên, email như trang đang ghi | Đạt (test) ở nhánh `feat/admin-redesign` (L08) |
| UAT-11 | FR-12 | Import file có một dòng sai | Báo lỗi dòng; không lưu nửa chừng | Đạt (test) |
| UAT-12 | FR-23 | Tạo tài khoản cho người vừa kết nạp | Báo thành công, gắn đúng người | Đạt |
| UAT-13 | FR-26 | Người ở UAT-12 đăng nhập Google | Vào `/me`, thấy đúng tên | Chưa chạy (cần Gmail thật) |
| UAT-14 | FR-26 | Thành viên mở từng link `/manage-clubs/...` | Luôn bị đưa về `/me` | Đạt |
| UAT-15 | FR-26 | Ban chủ chốt mở mục không có quyền | Báo "Bạn chưa được cấp quyền" | Đạt |
| UAT-16 | FR-25 | Kích hoạt nhiệm kỳ không có Chủ nhiệm | Bị từ chối | Đạt (test) |
| UAT-17 | FR-25 | Kích hoạt nhiệm kỳ hợp lệ | Vai trò đổi theo danh sách; Chủ nhiệm cũ mất quyền đổi vai trò | Đạt (test) |
| UAT-18 | FR-30 | Giao việc hạn trong quá khứ, rồi hạn tương lai | Lần đầu bị chặn; lần sau người trong ban nhận việc | Đạt |
| UAT-19 | FR-32 | Thành viên bấm "Đánh dấu đã xong" | Trạng thái và giờ xong được lưu | Đạt |
| UAT-20 | FR-31 | Sửa hạn một việc đã giao | Hạn mới được lưu, tính lại lịch nhắc | Đạt ở nhánh `feat/admin-redesign` (L10) |
| UAT-21 | FR-33 | Chọn Gmail gửi nhắc, bấm nhắc ngay hai lần | Nhận đúng một mail | Chưa chạy (cần Gmail thật) |
| UAT-22 | FR-34 | So bảng đóng góp với danh sách việc | Khớp công thức BR-35 | Đạt (test) |
| UAT-23 | FR-41 | Gửi mail cho 2 địa chỉ của mình, có biến và đính kèm | Đúng tên từng người, mở được file | Chưa chạy (cần Gmail thật) |
| UAT-24 | FR-41 | Lấy người nhận chỉ gồm đơn Đạt | Không lẫn đơn Không đạt | Đạt ở nhánh `feat/admin-redesign` (L06) |
| UAT-25 | FR-42 | Quét một bài Facebook thật | Danh sách khớp người tương tác | Chưa chạy (cần Facebook thật) |
| UAT-26 | FR-43 | Tạo khung, mở link công khai, tải ảnh về | Ảnh 1080×1080 có khung | Chưa chạy |
| UAT-27 | FR-40 | Thêm, sửa, xóa một sự kiện có ảnh | Trang Sự kiện đổi theo | Chưa chạy |
| UAT-28 | NFR-01 | Không đăng nhập, đọc thẳng bảng đơn, thành viên | Bị từ chối | Đạt |

**Điều kiện đưa lên production đề xuất:** không còn lỗi mức Cao; UAT-13, 21, 23 đã chạy trên web thật; `npm test`, `npx supabase test db`, `npm run build` đều đạt.
