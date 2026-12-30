import type { EmailAttachment } from "./template";

export type SendEmailPayload = {
  to: string;
  /** Chỉ dạng `Tên hiển thị <email>`; máy chủ bỏ địa chỉ và luôn gửi từ Gmail của người gọi. */
  from?: string;
  subject: string;
  html: string;
  attachmentUrl?: string;
  driveId?: string;
  attachmentName?: string;
  imageAttachment?: EmailAttachment;
  variables?: Record<string, string>;
  recipientId?: string;
  campaignId?: string;
  /** CLB đang chọn (bắt buộc: máy chủ kiểm quyền theo CLB này). */
  clubId: string;
};
