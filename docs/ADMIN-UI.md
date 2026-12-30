# Quy tắc giao diện quản trị (`/manage-clubs`)

Bộ dùng chung nằm ở `src/components/admin/ui/`. Chỉ dùng, không sửa. Chế độ thiết kế: Operate (gọn, quen thuộc, thống nhất).
Mẫu tham khảo: `AdminOverview.tsx`, `AdminShell.tsx`. Màu và biến CSS: `src/app/globals.css`.

## Nguyên tắc

1. **Trang là một khung trắng phẳng** do `AdminShell` dựng sẵn (lề, bề rộng 1240px). Màn chỉ trả `<section>`, không tự thêm `max-w-*`, `p-*`, viền hay nền bao ngoài.
2. **Đầu trang = `PageHeader`**: h1 + mô tả một câu + hành động bên phải. Không có nhãn nhỏ phía trên tiêu đề.
3. **Một nút `primary` mỗi màn.** Còn lại `secondary`, `ghost`.
4. **Ít khung.** `Panel` chỉ có tiêu đề và một đường kẻ. Danh sách ngăn nhau bằng đường kẻ mảnh (`divide-y divide-line`), chữ thẳng lề với tiêu đề, không thụt vào. Hàng bấm được: `-mx-3 rounded-lg px-3 hover:bg-canvas`.
5. **Màu chỉ nằm ở dữ liệu.** Trạng thái đơn dùng `StatusDot`; xong/đạt dùng `success`; quá hạn/lỗi dùng `danger`; gần hạn/đầy dùng `warning`. Nền chữ nhật tô màu để trang trí thì bỏ.
6. **Thêm và sửa đều mở trong `Drawer`** (ngăn kéo bên phải). Danh sách phía sau giữ nguyên chỗ cuộn.
7. **Xóa không nằm trên mỗi dòng.** "Xóa" là nút `danger` ở cuối form sửa, hỏi lại bằng `Modal` có nút `danger-solid`.
8. **Báo kết quả bằng `Toast`** (đáy màn hình, không đẩy nội dung), kèm `ToastButton` "Hoàn tác" khi làm ngược lại được. `Notice` chỉ cho lời nhắc nằm sẵn trong trang.
9. **Đủ trạng thái**: hover, focus, disabled, đang tải (khối `animate-pulse bg-wash`, không vòng xoay), rỗng (`EmptyState`), lỗi (nói rõ và có "Tải lại").
10. **Điện thoại (dưới 1024px, tiền tố `max-lg:`)**: không tràn ngang ở 375px, nút cao 44px, bảng rộng đổi thành danh sách.

Chữ: h1 và số lớn dùng `font-display` (Phudu); h2 17px đậm; thân 15px; chữ phụ `text-[14px] text-muted`; nhỏ nhất 13px (`text-xs`). Số trong bảng: `tabular-nums`.
Bo góc: `rounded-lg` (4px) cho nút và ô nhập, `rounded-xl` (6px) cho khung nổi. Không đổ bóng, trừ thứ nổi lên trên trang (menu, hộp thoại).

## Component

```tsx
<Button variant="primary" icon="plus" onClick={openCreate}>Thêm thành viên</Button>
<Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : "Lưu"}</Button>
<Button variant="ghost" size="sm" icon="arrow-up" aria-label="Chuyển lên" />   {/* chỉ icon: bắt buộc aria-label */}
<ButtonLink href="/manage-clubs/members">Xem</ButtonLink>
```
`variant`: `primary | secondary | ghost | danger | danger-solid | inverse` (mặc định `secondary`; `inverse` chỉ dùng trên nền mực). `size`: `sm` 32px, `md` 38px; điện thoại tự cao lên 40 và 44px. `type` mặc định là `"button"`.

```tsx
<Drawer open={creating} title="Thêm thành viên" onClose={close}>
  <form onSubmit={save} className="space-y-4">
    <Field label="Họ và tên"><input required className={inputClass} /></Field>
    <div className={drawerActions}><Button type="submit" variant="primary">Thêm thành viên</Button><Button onClick={close}>Hủy</Button></div>
  </form>
</Drawer>
```
`drawerActions` (xuất từ `ui/Drawer`) là hàng nút dính đáy, đặt cuối form. `wide` cho form dài. Mở ra tự focus ô đầu (hoặc `data-autofocus`); đã gõ thì bấm ra ngoài không đóng.

```tsx
{confirming && <Modal title="Xóa ban?" onClose={cancel} busy={busy} footer={<><Button data-autofocus="" onClick={cancel}>Hủy</Button><Button variant="danger-solid" onClick={remove}>Xóa</Button></>}>…</Modal>}
<Modal size="lg" title="Import Excel" onClose={close}>…</Modal>
{notice && <Toast onClose={clear} action={<ToastButton onClick={undo}>Hoàn tác</ToastButton>}>{notice}</Toast>}
{selected.length > 0 && <ActionBar label={`${selected.length} đơn đã chọn`}><Button>…</Button><Button variant="inverse">Bỏ chọn</Button></ActionBar>}
```
`Modal`, `Toast`, `ActionBar`: chỉ render khi cần (`{x && <…/>}`); chuyển động đóng tự chạy.

- `Panel title actions padded`: `padded={false}` khi bên trong là danh sách hoặc bảng.
- `FilterTabs`: hàng lọc có số đếm. `Segmented`: chọn 1 trong 2 đến 4 lựa chọn ngắn, thay cho `<select>` ở thao tác lặp nhiều (điểm danh, kết quả); `tone: "good" | "bad"` tô xanh lá hoặc đỏ khi chọn.
- `Badge tone`: `neutral | info | warning | danger | success`. `StatusDot status`: trạng thái đơn; `statusColor` cho thanh màu. `Progress value`: thanh mảnh 0 đến 1, luôn kèm số bằng chữ.
- `ActionMenu`: gom hành động phụ sau một nút. `EmptyState title description action`. `Notice tone action`.
- `Field label hint error`: nhãn + một ô nhập, tự gắn `aria-describedby`, `aria-invalid`. `inputClass` cho mọi ô nhập, `checkClass` cho ô tick và nút tròn.
- `Icon name size`: danh sách tên trong `ui/Icon.tsx`. Không dùng ký tự ☰ ▲ ✕ làm icon.

## Mẫu bố cục

**Danh sách + chi tiết** (Đơn ứng tuyển, Phỏng vấn, Biểu mẫu, Ban): từ 1024px nằm cạnh nhau, luôn mở sẵn mục đầu; hẹp hơn thì chi tiết thay chỗ danh sách, có nút quay lại.
```tsx
<div className="border-b border-line lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
  <ul>…hàng: `border-b border-line`, đang chọn: `bg-primary-soft`, hover: `bg-canvas`…</ul>
  <div className="lg:border-l lg:border-line lg:pb-6 lg:pl-7 lg:pt-5"><div className="lg:sticky lg:top-5">…</div></div>
</div>
```

**Bảng**: `<div className="overflow-x-auto"><table className="w-full">`, đầu cột `text-left text-[13px] font-medium text-muted border-b border-line`, ô `py-3 pr-3 border-b border-line`, hàng `hover:bg-canvas`. Không tô nền đầu bảng. Điện thoại: đổi thành danh sách.

**Mở thẳng một mục từ nơi khác** (`Tìm nhanh`, Tổng quan): đường dẫn `?mo=<id>`, đọc bằng `useLinkParams` trong `adminClient.ts` (mẫu: `ClubMembersManager.tsx`).
