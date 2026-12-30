import { MAX_HTML_LENGTH, MAX_SUBJECT_LENGTH } from "./validators.ts";

export type RecipientRecord = Record<string, string>;

export type EmailImageAsset = {
  name: string;
  mimeType: string;
  source: string;
  isSvg: boolean;
  svgText?: string;
};

export type EmailAttachment = {
  filename: string;
  content: string;
  contentType?: string;
  encoding?: "base64" | "utf8";
};

/** Tên biến là tên cột trong file nên có thể có dấu và khoảng trắng: `{{Họ tên}}`. */
export const VARIABLE_REGEX = /{{([^{}<>]+)}}/g;

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const sameName = (value: string) => value.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/** Giá trị của biến: ưu tiên đúng tên, rồi tới tên chỉ khác hoa/thường hoặc khoảng trắng. Không có thì rỗng. */
function valueOf(record: RecipientRecord, variable: string) {
  // Ô soạn thư đổi "&" thành "&amp;" và khoảng trắng thành "&nbsp;".
  const name = variable.replaceAll("&nbsp;", " ").replaceAll("&amp;", "&").trim();
  const key = name in record ? name : Object.keys(record).find((item) => sameName(item) === sameName(name));
  return key === undefined ? "" : String(record[key] ?? "");
}

export function interpolateTemplate(html: string, record: RecipientRecord) {
  return html.replace(VARIABLE_REGEX, (_, name: string) => escapeHtml(valueOf(record, name)));
}

/** Thay biến trong tiêu đề thư: chữ thường, một dòng, không mã hóa HTML ("O'Bình & Bạn" giữ nguyên). */
export function interpolateSubject(subject: string, record: RecipientRecord) {
  return subject.replace(VARIABLE_REGEX, (_, name: string) => valueOf(record, name).replace(/\s+/g, " "));
}

export function interpolateSvgTemplate(svg: string, record: RecipientRecord) {
  return svg.replace(/\{([\p{L}\p{M}\p{N}_. -]+)\}/gu, (_, name: string) => escapeHtml(valueOf(record, name)));
}

const IMAGE_TYPE_BY_EXTENSION: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp",
};

/** Luôn trả về kiểu `image/*` (máy chủ từ chối kiểu khác): theo mimeType, rồi tiền tố data URL, rồi đuôi tên file, mặc định image/png. */
export function resolveImageMimeType(image: EmailImageAsset): string {
  if (image.mimeType.startsWith("image/")) return image.mimeType;
  const fromDataUrl = /^data:(image\/[\w.+-]+)[;,]/i.exec(image.source)?.[1];
  if (fromDataUrl) return fromDataUrl.toLowerCase();
  const ext = image.name.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_TYPE_BY_EXTENSION[ext] ?? "image/png";
}

export function buildImageAttachment(
  image: EmailImageAsset,
  record?: RecipientRecord
): EmailAttachment {
  if (image.isSvg && image.svgText) {
    const svgText = record
      ? interpolateSvgTemplate(image.svgText, record)
      : image.svgText;

    return {
      filename: image.name,
      content: svgText,
      contentType: resolveImageMimeType(image),
      encoding: "utf8",
    };
  }

  const base64 = image.source.includes(",")
    ? image.source.split(",").slice(1).join(",")
    : image.source;

  return {
    filename: image.name,
    content: base64,
    contentType: resolveImageMimeType(image),
    encoding: "base64",
  };
}

/** Nội dung có chữ hoặc ảnh/bảng (bỏ thẻ HTML rỗng và `&nbsp;`). */
export function htmlHasContent(html: string) {
  if (/<(img|table|video|iframe|hr)\b/i.test(html)) return true;
  return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").trim().length > 0;
}

/** Kiểm trước khi gửi. Trả về thông báo tiếng Việt, hoặc null nếu hợp lệ. Giới hạn khớp /api/send-email. */
export function checkComposeBeforeSend(subject: string, html: string): string | null {
  if (!subject.trim()) return "Tiêu đề thư đang trống.";
  if (!htmlHasContent(html)) return "Nội dung thư đang trống.";
  if (subject.length > MAX_SUBJECT_LENGTH) return `Tiêu đề dài quá ${MAX_SUBJECT_LENGTH} ký tự.`;
  if (html.length > MAX_HTML_LENGTH) return "Nội dung thư quá lớn (tối đa 500 KB).";
  return null;
}
