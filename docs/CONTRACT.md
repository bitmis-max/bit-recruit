# Hợp đồng Đợt 10: giao diện mới cho toàn web (2026-12-30)

Hợp đồng cũ vẫn có hiệu lực: `docs/CONTRACT-1.md` … `docs/CONTRACT-9.md`. Nhánh `feat/ui-redesign`. Mọi agent là agent **mới**, model Opus 5.6 mức high (người dùng cho phép trong phiên này).

## 1. Yêu cầu của người dùng

> "tôi khá thích uiux này nhưng bạn có thể áp những câu văn đã dùng ở bản cũ được không, chỉ giữ ui/ux thôi"

- **Bố cục, màu, phông, chuyển động, cách dùng: theo bản vẽ** (thư mục và ảnh chụp ghi trong prompt).
- **Câu chữ: giữ NGUYÊN VĂN web đang chạy** (commit `3d7eede`), kể cả dấu câu và cách viết hoa. Chữ trong bản vẽ là chữ thử, KHÔNG dùng. Được: tách một câu ra hai phần tử, bỏ ký tự trang trí (`↗ → ✳`) để thay bằng icon, bỏ `<br>`.
- **Không mất chức năng nào.** Bản vẽ vẽ thiếu nhiều chức năng của web thật. Trước khi sửa một màn, đọc hết code cũ (`git show 3d7eede:<file>`), liệt kê mọi nút, trạng thái, câu báo lỗi, quyền; làm xong đối chiếu lại đủ.
- Nhãn mới chỉ thêm khi UI mới bắt buộc phải có chữ mà web cũ không có. Dùng lại từ đã có trong web, ngắn nhất, và **liệt kê trong báo cáo**. Đã duyệt sẵn: "Tìm nhanh", "Menu", "Hoàn tác", "Tiếp tục", "Quay lại", "Ảnh trước", "Ảnh sau", "Đóng", "Đã lưu", "Thử lại".

## 2. Nền tảng đã xong (lead) — chỉ dùng, không sửa

`src/app/globals.css`, `src/app/layout.tsx`, `next.config.ts`, `src/components/site/*`, `src/components/navigation/*`, `src/components/admin/ui/*`, `AdminShell.tsx`, `AdminOverview.tsx`, `QuickSearch.tsx`, `adminClient.ts`, `useDialog.ts`. Cần thêm hoặc thấy lỗi ở đây thì ghi vào báo cáo.

- **Màu** (class Tailwind `bg-… text-… border-…`): `ink muted line line-strong canvas wash active`, `bit-blue bit-yellow bit-red`, `primary primary-dark primary-soft`, `danger success warning` (+ `-dark`, `-soft`, `warning-ink`). Trên ba màu `bit-*` chữ luôn là mực, không chữ trắng. Không dùng zinc, slate, emerald, amber, rose, gradient, `dark:`.
- **Màu đã đổi hàng loạt bằng script:** chỗ trước đây dùng xanh lá (emerald) cho nghĩa "đạt, xong, thành công" nay ra xanh dương (`primary`) → sửa lại thành `success`.
- **Trang công khai và thành viên**: lớp `site-*` trong `globals.css`: `site-h1/h2/h3/display`, `site-lead`, `site-section`, `site-dark`, `site-btn` (+ `-light -primary -outline`), `site-square`, `site-link`, `site-hex-list`, `site-notice` (+ `-warm`), `site-field` / `site-input` / `site-error > span` / `site-hint`, `site-tabs`, `site-rise`, `site-after`, `site-reveal`. Component: `PageTransition` (bọc nội dung từng `page.tsx`), `SiteLink` (mọi link nội bộ giữa trang công khai), `Cube`, `CubeMark`, `StoredImage` (ảnh trên Supabase Storage, bắt buộc có `sizes`), `PublicLoading`.
- Mỗi trang gắn `data-chapter="blue|yellow|red|white"` ở `<main>` → biến `--chapter`; phải khớp màu thanh trên (`chapterOf` trong `PublicNavbar.tsx`).
- **CSS riêng của trang**: đặt cạnh component (vd. `components/home/home.css`), bọc trong `@layer components { … }`, tên lớp có tiền tố riêng (`home-`, `clubs-`, `events-`, `recruit-`, `apply-`, `login-`, `me-`, `frame-`), import ở component. Chuyển động tôn trọng `prefers-reduced-motion` (khối toàn cục đã tắt sẵn animation/transition).
- **Trang quản trị**: theo `docs/ADMIN-UI.md`.

Bảng đổi tên lớp từ bản vẽ (`bit.css`) sang code:

| Bản vẽ | Code | Bản vẽ | Code |
|---|---|---|---|
| `.nut` `-trang` `-xanh` `-vien` | `site-btn` `-light` `-primary` `-outline` | `.truong` `.nhap` `.bao-loi` | `site-field` `site-input` `site-error` |
| `.h-lon` `.h-vua` `.h-nho` | `site-h1` `site-h2` `site-h3` | `.tab` | `site-tabs` |
| `.dan` `.gach` | `site-lead` `site-link` | `.bao` `.bao.vang` | `site-notice` `-warm` |
| `.chuong` `.nen-muc` | `site-section` `site-dark` | `.dong` `.sau` `.len` | `site-rise` `site-after` `site-reveal` |
| `.khuyu` `.vuong` | `site-hex-list` `site-square` | `.khoi` `.mat-svg` | `<Cube>` `<CubeMark>` |

Lớp khác trong `bit.css` (`.mo-dau .gt .chon .tuong .dai .sk .tuyen .vi-tri .don .cua-toi …`) chuyển vào CSS riêng của trang, đổi tên theo tiền tố.

## 3. Ghép chữ cũ vào bố cục mới

**Trang chủ** (`src/app/page.tsx`)
1. Mở đầu nền xanh: h1 "CLB Tin học Ngân hàng / BIT - BAV"; đoạn "Banking Information Technology / Cùng học hỏi - Sáng tạo - Trưởng thành qua công nghệ."; nút "Giới thiệu", và "Đăng ký ngay" khi đợt tuyển đang mở; `Cube` ba mặt là link, nhãn "Giới thiệu", "Sự kiện", "Tuyển thành viên".
2. Bố cục "tiêu đề trái, nội dung phải": h2 "Một cộng đồng công nghệ luôn chuyển động"; hai đoạn giới thiệu; ba số liệu (2010 Năm thành lập, Học tập Chia sẻ kiến thức, Sáng tạo Cùng làm điều mới); ba giá trị ("Học hỏi không ngừng", "Kết nối chân thành", "Phát triển cùng nhau") thành các dòng chữ có vệt màu xanh, vàng, đỏ như bản vẽ.
3. Bộ chọn ban (nửa vàng, nửa mực): tiêu đề "Hợp với bạn nếu…"; mỗi lựa chọn là `fit_for` của một ban trong DB; bên phải tên ban + `duties` + link sang `/clubs`. Dưới 2 ban có `fit_for` thì ẩn cả khối.
4. "Sự kiện tuyển CTV Gen 17" + câu dẫn + "Bắt đầu từ một cuộc gặp" + hai đoạn + nút "Tìm hiểu cơ hội tham gia".
5. Tường ảnh: tiêu đề "Ảnh hoạt động của CLB", chú thích = `alt` cũ, câu "Những khoảnh khắc trên hành trình trở thành một phần của BIT"; bấm ảnh mở to (`<dialog data-lock>`, phím mũi tên, Esc).
6. "Thanh xuân được tạo nên từ những điều cùng làm." + đoạn thành lập 28 - 04 - 2010.
7. Dải đỏ cam cuối trang (dùng chung với `/clubs`, `/events`): "Bạn đã sẵn sàng? Hẹn gặp bạn tại BIT.", đếm ngược, chữ khổng lồ "Đăng ký ngay" là link sang `/positions`. Đóng đợt: "Đợt tuyển này đã kết thúc." hoặc "Hiện chưa có đợt tuyển đang mở." + "Theo dõi BIT để biết đợt tuyển tiếp theo." + "Theo dõi BIT trên Facebook". Đợt không hạn: "Đợt tuyển đang mở, chưa đặt hạn đóng đơn.".

**Đếm ngược**: tự viết, nhỏ, thay `@leenguyen/react-flip-clock-countdown` (lead gỡ thư viện sau). Nhãn "Ngày", "Giờ", "Phút", "Giây"; `aria-label="Đếm ngược đến khi kết thúc đợt tuyển"`; không đọc từng giây cho trình đọc màn hình; hết giờ thì đổi sang trạng thái đóng; không lệch HTML giữa máy chủ và trình duyệt.

**/clubs**: "Nhiều ban, một bản giao hưởng" + đoạn "Được thành lập vào năm 2010…"; "Các ban trong CLB"; mỗi ban một khối màu + ảnh, `duties`, "Hợp với bạn nếu…" + `fit_for`, `<details>` "Xem giới thiệu đầy đủ" / "Thu gọn" + `description`; các câu rỗng và lỗi cũ; dải cuối.
**/events**: "BIT'S EVENTS"; danh sách tên lớn, mô tả (rỗng: "Thông tin về sự kiện sẽ được cập nhật."), ảnh; "Chưa tải được sự kiện.", "Chưa có sự kiện nào được đăng."; dải cuối.
**/positions**, **/clubs/[clubId]**: "Cơ hội tham gia BIT" + câu dẫn; "Giới thiệu CLB BIT" (link quay lại); tên và mô tả đợt; dòng vị trí "Ứng tuyển" / "Chưa nhận đơn"; "CLB hiện chưa có ban nào mở tuyển."; các câu lỗi cũ. Mục "Nộp đơn xong thì sao?" của bản vẽ không có chữ cũ → bỏ.
**Đơn** (`/positions/[id]/apply`): "Đơn ứng tuyển" + câu dẫn; "Quay lại các ban đang tuyển"; "VỊ TRÍ ỨNG TUYỂN"; ba bước "Thông tin liên hệ", "Câu hỏi", "Chọn ca phỏng vấn"; nút "Tiếp tục", "Quay lại", "Gửi đơn ứng tuyển".
**Đăng nhập, /me, /frames**: bố cục theo bản vẽ, chữ y như cũ.

## 4. Hợp đồng code giữa các agent

**`src/lib/recruitment/apply-draft.ts`** (FE-2 viết, tester viết test) — nhớ đơn đang điền dở trên máy của ứng viên:
```ts
export type ApplyDraft = { savedAt: number; values: Record<string, unknown> };
export function draftKey(positionId: string): string;                       // "bit:don:" + positionId
export function readDraft(raw: string | null, now: number): ApplyDraft | null; // hỏng, sai dạng, hoặc quá 7 ngày → null
export function keepKnown(values: Record<string, unknown>, questionIds: string[]): Record<string, unknown>; // bỏ câu hỏi không còn trong biểu mẫu
```
Lưu vào `localStorage` khi rời ô hoặc ngừng gõ ~600ms; gửi xong thì xóa. Trình duyệt chặn lưu trữ thì vẫn nộp đơn bình thường.

**`src/lib/recruitment/interview-drafts.ts`** (FE-4 viết, tester viết test) — tự lưu ở màn Phỏng vấn:
```ts
export type Saved = { status: string; result: string; score: number | null; comment: string | null };
export type Draft = { status?: string; result?: string; score?: string; comment?: string };
/** Gộp `change` vào nháp. Chấm kết quả khác "pending" khi người đó còn "scheduled" (và nháp chưa đổi status) thì tự đặt "attended".
 *  Ô nào bằng bản đã lưu thì bỏ (điểm so theo số: "8.0" bằng 8, rỗng bằng null; ghi chú rỗng bằng null). Không còn gì → null. */
export function mergeDraft(saved: Saved, draft: Draft | undefined, change: Draft): Draft | null;
/** Giá trị gửi DB: điểm rỗng → null, ghi chú cắt khoảng trắng, rỗng → null. Nhận cả dấu phẩy ("8,5" = 8.5). Điểm không phải số, < 0 hoặc > 99.99 → null (không lưu). */
export function draftValues(draft: Draft): Partial<Saved> | null;
```
- Chọn tham dự hoặc kết quả: lưu sau ~600ms. Điểm, ghi chú: lưu khi rời ô hoặc ngừng gõ ~800ms.
- Mỗi ứng viên một hàng đợi: đang lưu thì không gửi chồng, xong mới gửi phần mới. Lưu xong cập nhật dòng, tính lại nháp bằng `mergeDraft(dòng mới, nháp hiện tại, {})`.
- Lỗi mạng: nháp còn nguyên, hiện câu lỗi cũ, nút "Lưu đánh giá" để thử lại và dòng "N người chưa lưu". Rời trang khi còn nháp vẫn cảnh báo.

**`?mo=<id>`** (dùng `useLinkParams` trong `adminClient.ts`): FE-4 làm cho Phỏng vấn (`mo` = id ca), FE-6 làm cho Giao việc (`mo` = id việc). Đơn ứng tuyển và Thành viên lead đã nối, phải giữ.

**Giới hạn dung lượng** (Vercel chỉ nhận yêu cầu tối đa 4,5 MB): ảnh sự kiện **4 MB**, ảnh đính kèm một mail **2 MB** (tệp gốc; máy chủ chặn khi chuỗi base64 quá 3 MB). Ảnh ban vẫn **5 MB** vì trình duyệt tải thẳng lên Supabase. BE đã đổi ở máy chủ; FE-6 (sự kiện) và FE-7 (mail) đổi ở giao diện và câu báo tương ứng.

## 5. Phạm vi file

| Agent | File được sửa |
|---|---|
| FE-1 trang công khai | `src/app/page.tsx`, `src/app/clubs/**`, `src/app/events/**`, `src/app/positions/page.tsx`, `src/components/home/*`, `src/components/events/*`, `src/components/recruitment/*` |
| FE-2 làm việc của người dùng | `src/app/positions/[id]/apply/**`, `src/components/ApplyForm.tsx`, `src/components/apply/*` (mới), `src/lib/recruitment/apply-draft.ts` (mới), `src/app/login/**`, `src/app/register/**`, `src/components/auth/*`, `src/app/me/**`, `src/components/member/*`, `src/app/frames/**`, `src/components/frames/*` |
| FE-3 đợt tuyển, biểu mẫu | `admin/recruitment/`: `RecruitmentManager`, `FormBuilder`, `QuestionFields`, `ApplicantImportDialog`; `admin/FormTemplatesManager.tsx` |
| FE-4 đơn, phỏng vấn | `admin/recruitment/`: `ApplicationsManager`, `ApplicationDetail`, `ApplicantAnswersModal`, `InterviewsManager`, `SessionDetail`, `SessionForm`, `loadAnswers.ts`, `useDialogFocus.ts`; `src/lib/recruitment/interview-drafts.ts` (mới) |
| FE-5 con người | `admin/`: `ClubMembersManager`, `ClubAccountsManager`, `MemberImportDialog`, `memberImport.ts`, `TermsManager`; `admin/recruitment/TeamsManager.tsx` |
| FE-6 hoạt động | `admin/tasks/*`, `admin/EventsManager.tsx`, `admin/frames/*` |
| FE-7 truyền thông | `admin/scan/*`, `src/components/MailMergeApp.tsx`, `src/components/{data,email,campaign}/*`, `src/hooks/useSender.ts`, `src/hooks/useTemplates.ts` |
| BE (`api-agent`) | `src/app/api/**`, `src/app/auth/**`, `src/lib/**` (trừ hai file mới ở mục 4), `src/hooks/useAuth.ts` |
| DB (`db-agent`) | `supabase/migrations/` (một file mới), `supabase/tests/`, `docs/database.md` |
| Tester | `tests/unit/`, kịch bản trong thư mục tạm. Không sửa `src/` |

Không ai sửa file ngoài phần của mình. Thấy lỗi ở file người khác thì ghi vào báo cáo.

## 6. Kiểm tra trước khi báo xong

1. Web chạy thử có sẵn ở `http://localhost:3100` (Supabase trên máy). **Không bật thêm `next dev`, không chạy `next build`.** Các agent dùng chung: trang báo lỗi ở file không phải của mình thì đợi một phút rồi thử lại.
2. Trình duyệt: `playwright-cli -s=<tên agent>`; máy ít bộ nhớ nên xem xong là đóng (`playwright-cli -s=<tên> close`). Tài khoản: `chunhiem@local.test` / `localtest123`.
3. Chụp từng màn ở 1360 và 375px, **mở ảnh xem**, so với ảnh bản vẽ; thử luồng chính (thêm, sửa, xóa hộp hỏi lại, lỗi, rỗng, tên rất dài). Dữ liệu thử tự tạo thì tự xóa; không đụng dữ liệu của người khác tạo.
4. `node <thư mục tạm>/w/chu.mjs D:/bit-recruit <file của mình…>`: mọi dòng MẤT / MỚI phải giải thích được.
5. `npx tsc --noEmit` sạch ở file của mình; `npx eslint <file của mình>` không thêm lỗi; `npm test` xanh.

Cấm: commit, push, deploy, đọc `.env.local`, đụng DB thật, `supabase db reset`, cài thêm thư viện, sửa `.claude/`, `.mcp.json`, `AGENTS.md`.
