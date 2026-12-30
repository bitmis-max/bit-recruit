# Tài liệu phân tích nghiệp vụ (BA): web quản lý CLB BIT

Mô tả hệ thống **đang có** (production tháng 11/2026, `main` = `cc7b0c9`), lập ngày 2026-12-29 từ code, database và chạy thử trên máy local.

| Tài liệu | Trả lời câu hỏi | Đọc khi |
|---|---|---|
| [01. Tổng quan và phạm vi](01-tong-quan-va-pham-vi.md) | Web giải quyết việc gì, cho ai, đến đâu | Mới vào dự án, bàn giao nhiệm kỳ |
| [02. Quy trình nghiệp vụ](02-quy-trinh-nghiep-vu.md) | Công việc chạy qua những bước, trạng thái nào | Cần hiểu luồng |
| [03. Đặc tả yêu cầu](03-dac-ta-yeu-cau.md) | Hệ thống phải làm gì, theo quy tắc nào | Sửa hoặc thêm chức năng |
| [04. Kịch bản nghiệm thu](04-kich-ban-uat.md) | Thử thế nào để biết là đúng | Trước khi đưa bản mới lên |
| [05. Kết quả kiểm tra luồng](05-ket-qua-kiem-tra-luong.md) | Luồng nào chạy đúng, luồng nào lỗi | Chọn việc cần sửa |

Tài liệu liên quan: [hướng dẫn sử dụng](../HUONG-DAN-SU-DUNG.md) (thao tác từng màn hình), [thiết kế database](../database.md) (bảng, phân quyền dữ liệu).

**Mã dùng chung:** `FR` là yêu cầu chức năng, `BR` là quy tắc nghiệp vụ, `NFR` là yêu cầu phi chức năng (bảo mật, tốc độ…), `UAT` là kịch bản nghiệm thu, `L` là lỗi hoặc khoảng trống. Khi đổi hành vi của hệ thống, sửa `FR`/`BR` và `UAT` tương ứng.

## Thuật ngữ

| Từ | Nghĩa |
|---|---|
| Đợt tuyển | Một lần mở tuyển, có ngày bắt đầu và kết thúc |
| Vị trí | Một chỗ tuyển trong đợt, thuộc một ban, có một biểu mẫu |
| Biểu mẫu / mẫu | Biểu mẫu là bộ câu hỏi của một vị trí; mẫu là bản gốc để sao chép ra biểu mẫu |
| Ca phỏng vấn | Một khung giờ của một vị trí, có vòng, địa điểm, sức chứa |
| Kết nạp | Chuyển đơn "Đạt" thành hồ sơ thành viên |
| Nhiệm kỳ | Giai đoạn có một danh sách Ban chủ nhiệm và Ban chủ chốt |
| Ban chính | Ban dùng để xét phạm vi của Ban chủ chốt; một người có thể thuộc nhiều ban |
| Bookmarklet | Nút lưu trên thanh dấu trang, chạy đoạn mã nhỏ trên trang Facebook đang mở |
