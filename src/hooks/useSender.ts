import { useState, useCallback, useEffect, useMemo, type Dispatch, type SetStateAction } from "react";
import { type Session } from "@supabase/supabase-js";
import { type RecipientRow } from "./useTemplates";
import { requestJson } from "../components/admin/adminClient";
import type { SendEmailPayload } from "../lib/email/sender";
import { isValidEmail, MAX_IMAGE_CONTENT_LENGTH } from "../lib/email/validators";
import {
  buildImageAttachment,
  checkComposeBeforeSend,
  interpolateSubject,
  interpolateTemplate,
  type EmailImageAsset,
} from "../lib/email/template";

const MAX_RETRY = 2;
const RETRY_WAIT_MS = 2000;
const RATE_LIMIT_MS = 600;
const MAX_CONSECUTIVE_FAILURES = 5;

/** Tên hiển thị của người gửi (nếu tài khoản Google có). Máy chủ chỉ dùng tên, địa chỉ luôn là Gmail của người gửi. */
function senderFrom(session: Session | null) {
  const email = session?.user?.email;
  const meta = session?.user?.user_metadata as { full_name?: unknown; name?: unknown } | undefined;
  const raw = typeof meta?.full_name === "string" ? meta.full_name : typeof meta?.name === "string" ? meta.name : "";
  const name = raw.replace(/[\s<>"\\]+/g, " ").trim();
  return email && name ? `${name} <${email}>` : undefined;
}

/** Ảnh quá lớn thì trả câu báo lỗi. Kiểm ngay lúc chọn ảnh và lần nữa trước khi gửi (Vercel chặn yêu cầu trên 4,5 MB). */
export function checkImageSize(image: EmailImageAsset): string | null {
  return buildImageAttachment(image).content.length > MAX_IMAGE_CONTENT_LENGTH ? "Ảnh đính kèm quá lớn (tối đa 2 MB). Hãy chọn ảnh nhỏ hơn." : null;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Gửi một thư. Chỉ tự gửi lại khi máy chủ báo 429 (gửi quá nhanh): lúc đó chắc chắn thư chưa đi.
 * Mất kết nối hoặc lỗi 5xx thì thư có thể đã đi rồi, gửi lại là người nhận bị hai thư: báo lỗi để người dùng tự quyết.
 */
async function postEmail(payload: SendEmailPayload, fallbackError: string) {
  const init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
  for (let attempt = 1; ; attempt += 1) {
    const result = await requestJson("/api/send-email", init, fallbackError);
    if (result.status !== 429 || attempt > MAX_RETRY) return result;
    await wait(RETRY_WAIT_MS * attempt);
  }
}

/** Dữ liệu của người nhận, bỏ các trường nội bộ (`__id`, `__status`, `__error`). */
const recipientValues = (row: RecipientRow | null) =>
  Object.fromEntries(Object.entries(row ?? {}).filter(([key]) => !key.startsWith("__"))) as Record<string, string>;

export function useSender({
  session,
  supabaseConfigured,
  clubId,
  rows,
  setRows,
  subject,
  html,
  importedImage,
  variableValues,
}: {
  session: Session | null;
  supabaseConfigured: boolean;
  clubId: string;
  rows: RecipientRow[];
  setRows: Dispatch<SetStateAction<RecipientRow[]>>;
  subject: string;
  html: string;
  importedImage: EmailImageAsset | null;
  variableValues: Record<string, string>;
}) {
  const [sending, setSending] = useState<"bulk" | "self" | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [sendingError, setSendingError] = useState<string | null>(null);

  const canSendBulk = useMemo(
    () => Boolean(rows.length) && (!supabaseConfigured || Boolean(session)),
    [rows.length, supabaseConfigured, session]
  );

  /** Lỗi chặn gửi (thiếu CLB, tiêu đề/nội dung rỗng, ảnh quá lớn), hoặc null nếu gửi được. */
  const precheck = useCallback(() => {
    if (!clubId) return "Chưa chọn CLB để gửi. Hãy quay lại trang quản trị và chọn CLB.";
    const composeError = checkComposeBeforeSend(subject, html);
    if (composeError) return composeError;
    return importedImage && checkImageSize(importedImage);
  }, [clubId, subject, html, importedImage]);

  /** Ghép nội dung thư cho một người nhận (hoặc cho thư thử khi không có dòng nào). */
  const buildMessage = useCallback((cleanRecipient: Record<string, string>) => {
    const overrides = Object.fromEntries(Object.entries(variableValues).filter(([, value]) => value !== ""));
    const templateValues = { ...cleanRecipient, ...overrides };
    const attachmentUrl = cleanRecipient.attachment_url ?? cleanRecipient.file_url ?? cleanRecipient.document_url ?? "";
    const attachmentName = cleanRecipient.attachment_name ?? cleanRecipient.file_name ?? cleanRecipient.filename ?? "";
    return {
      subject: interpolateSubject(subject, templateValues),
      html: interpolateTemplate(html, templateValues),
      attachmentUrl: attachmentUrl || undefined,
      driveId: cleanRecipient.drive_id || undefined,
      attachmentName: attachmentName || undefined,
      imageAttachment: importedImage ? buildImageAttachment(importedImage, cleanRecipient) : undefined,
    };
  }, [html, importedImage, subject, variableValues]);

  // Đang gửi mà đóng, tải lại hoặc rời khu quản trị thì trình duyệt hỏi lại. Đổi mục trong khu quản trị thì việc gửi vẫn chạy tiếp.
  useEffect(() => {
    if (sending !== "bulk") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // Link ra ngoài khu quản trị (vd. logo) đổi trang mà không tải lại nên trình duyệt không hỏi: ép tải lại trang.
    const leave = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (link.origin !== window.location.origin || link.pathname.startsWith("/manage-clubs")) return;
      event.preventDefault();
      event.stopPropagation();
      window.location.assign(link.href);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", leave, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", leave, true); };
  }, [sending]);

  const handleSend = useCallback(
    async (targets: RecipientRow[]) => {
      if (!targets.length) return;
      if (supabaseConfigured && !session) {
        setSendingError("Vui lòng đăng nhập Google trước khi gửi.");
        return;
      }
      const blocked = precheck();
      if (blocked) {
        setSendingError(blocked);
        return;
      }
      setSending("bulk");
      setProgress({ done: 0, total: targets.length });
      setSendingError(null);

      let done = 0;
      let consecutiveFailures = 0;

      for (const recipient of targets) {
        const values = recipientValues(recipient);
        const to = (values.email ?? "").trim();
        const valid = isValidEmail(to);
        const result = valid
          ? await postEmail({ to, from: senderFrom(session), clubId, ...buildMessage(values) }, "Gửi mail không thành công. Hãy thử lại.")
          : { ok: false, status: 400, error: "Địa chỉ người nhận không hợp lệ." };

        // Sửa theo id trên danh sách hiện tại: danh sách đã bị thay (vd. đổi CLB) thì không ghi đè.
        setRows((rows) => rows.map((row) => row.__id === recipient.__id ? { ...row, __status: result.ok ? "sent" : "failed", __error: result.error } : row));
        done += 1;
        setProgress({ done, total: targets.length });

        // Hết quyền Gmail hoặc hết phiên: gửi tiếp cũng hỏng.
        if (result.status === 401) {
          setSendingError(result.error);
          break;
        }
        // Địa chỉ sai là lỗi của riêng dòng đó, không tính vào chuỗi thất bại.
        if (!valid) continue;
        // Lỗi lặp lại (hết hạn mức ngày, mất mạng...) thì dừng, không thử tiếp từng người.
        consecutiveFailures = result.ok ? 0 : consecutiveFailures + 1;
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          setSendingError(`${result.error} Đã dừng gửi sau ${MAX_CONSECUTIVE_FAILURES} thư thất bại liên tiếp.`);
          break;
        }

        if (done < targets.length) await wait(RATE_LIMIT_MS);
      }

      setSending(null);
    },
    [buildMessage, clubId, precheck, session, supabaseConfigured, setRows]
  );

  /** Gửi thử cho chính mình. Trả về địa chỉ đã gửi, hoặc null nếu lỗi (lỗi nằm ở `sendingError`). */
  const handleSendSelf = useCallback(async (selectedRecipient: RecipientRow | null) => {
    const targetEmail = session?.user?.email;
    if (!targetEmail) {
      setSendingError("Không tìm thấy email của bạn. Vui lòng đăng nhập lại.");
      return null;
    }
    const blocked = precheck();
    if (blocked) {
      setSendingError(blocked);
      return null;
    }

    setSending("self");
    setSendingError(null);
    const message = buildMessage(recipientValues(selectedRecipient));
    const result = await postEmail({
      to: targetEmail,
      from: senderFrom(session),
      clubId,
      ...message,
      subject: "[TEST] " + message.subject,
    }, "Gửi email test thất bại.");
    setSending(null);
    if (result.ok) return targetEmail;
    setSendingError(result.error);
    return null;
  }, [buildMessage, clubId, precheck, session]);

  return {
    sending,
    progress,
    sendingError,
    canSendBulk,
    handleSend,
    handleSendSelf,
  };
}
