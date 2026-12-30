"use client";

import { useState } from "react";
import { checkComposeBeforeSend } from "../../lib/email/template";
import type { RecipientRow } from "../../hooks/useTemplates";
import { Button } from "../admin/ui/Button";
import { checkClass } from "../admin/ui/Field";
import { Modal } from "../admin/ui/Modal";
import { Notice } from "../admin/ui/Notice";
import { Panel } from "../admin/ui/Panel";
import { Progress } from "../admin/ui/Progress";

// Gmail cho tài khoản thường gửi khoảng 500 thư/ngày (Google Workspace nhiều hơn một chút). Nhắc khi gần mức này.
const GMAIL_DAILY_WARNING = 400;

export type SendControlsProps = {
  rows: RecipientRow[];
  subject: string;
  html: string;
  canSendBulk: boolean;
  progress: { done: number; total: number };
  sending: "bulk" | "self" | null;
  errorMessage?: string | null;
  onSendBulk: (targets: RecipientRow[]) => void;
  onSendSelf: () => void;
};

/** Bước 4: gửi thử cho bản thân, rồi gửi hàng loạt (hành động chính duy nhất của màn). */
export function SendControls({
  rows,
  subject,
  html,
  canSendBulk,
  progress,
  sending,
  errorMessage,
  onSendBulk,
  onSendSelf,
}: SendControlsProps) {
  const [confirming, setConfirming] = useState(false);
  const [includeSent, setIncludeSent] = useState(false);
  const closeConfirm = () => setConfirming(false);

  const sentCount = rows.filter((row) => row.__status === "sent").length;
  const unsent = rows.filter((row) => row.__status !== "sent");
  const failed = rows.filter((row) => row.__status === "failed");
  const targets = includeSent ? rows : unsent;
  const composeError = checkComposeBeforeSend(subject, html);
  const blocked = !!sending || Boolean(composeError);
  const fraction = progress.total ? progress.done / progress.total : 0;

  function openConfirm() {
    setIncludeSent(false);
    setConfirming(true);
  }

  function confirmSend() {
    setConfirming(false);
    onSendBulk(targets);
  }

  return (
    <Panel title="4. Gửi" className="shrink-0">
      {errorMessage ? <Notice tone="error" className="mb-4!">{errorMessage}</Notice> : null}
      {composeError ? <Notice tone="warning" className="mb-4!">{composeError} Hãy điền đủ để có thể gửi.</Notice> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon="mail" onClick={openConfirm} loading={sending === "bulk"} disabled={!canSendBulk || blocked}>
          {sending === "bulk" ? "Đang gửi..." : "Gửi hàng loạt"}
        </Button>
        <Button onClick={onSendSelf} loading={sending === "self"} disabled={blocked}>Gửi thử cho bản thân</Button>
      </div>

      {progress.total > 0 && (sending === "bulk" || sentCount + failed.length > 0) && (
        <div className="mt-4 text-[14px]">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-muted">Tiến độ</span>
            <span className="font-semibold tabular-nums">{progress.done}/{progress.total}</span>
          </div>
          <div role="progressbar" aria-label="Tiến độ gửi" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}>
            <Progress value={fraction} />
          </div>
        </div>
      )}
      <p className="mt-3 text-[14px] text-muted">
        {rows.length
          ? `${rows.length} người nhận${sentCount ? `, ${sentCount} đã gửi` : ""}${failed.length ? `, ${failed.length} gửi lỗi` : ""}.`
          : "Chưa có người nhận. Hãy nhập danh sách ở bước 1."}
      </p>
      {failed.length > 0 && (
        <ul tabIndex={0} aria-label="Lỗi" className="mt-2 max-h-56 divide-y divide-line overflow-y-auto overscroll-contain border-y border-line">
          {failed.map((row) => (
            <li key={row.__id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0 text-[14px] [overflow-wrap:anywhere]">
                <span className="block font-semibold">{row.email || row.full_name || row.name || "(Không có tên)"}</span>
                <span className="block text-danger">{row.__error}</span>
              </span>
              <Button size="sm" disabled={!canSendBulk || blocked} aria-label={`Gửi lại: ${row.email}`} onClick={() => onSendBulk([row])}>Gửi lại</Button>
            </li>
          ))}
        </ul>
      )}

      {confirming && (
        <Modal
          title={`Gửi cho ${targets.length} người?`}
          onClose={closeConfirm}
          footer={<>
            <Button data-autofocus="" onClick={closeConfirm}>Hủy</Button>
            <Button variant="primary" disabled={!targets.length} onClick={confirmSend}>Gửi {targets.length} thư</Button>
          </>}
        >
          <p>
            Danh sách có {rows.length} dòng: {sentCount} đã gửi trước đó, {failed.length} gửi lỗi, {rows.length - sentCount - failed.length} chưa gửi.
          </p>
          {sentCount > 0 && (
            <label className="mt-3 flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" className={`mt-0.5 ${checkClass}`} checked={includeSent} onChange={(event) => setIncludeSent(event.target.checked)} />
              <span>
                Gửi lại cả {sentCount} người đã nhận thư
                <span className="block text-xs text-muted">Mặc định chỉ gửi dòng chưa gửi hoặc gửi lỗi.</span>
              </span>
            </label>
          )}
          {targets.length >= GMAIL_DAILY_WARNING && (
            <Notice tone="warning" className="mt-3 mb-0!">
              Gmail chỉ cho gửi khoảng 500 thư mỗi ngày. Với {targets.length} người, một phần có thể bị từ chối. Hãy chia thành nhiều ngày nếu cần.
            </Notice>
          )}
          {!targets.length && <p className="mt-3 text-muted">Không còn ai chưa gửi. Tick ô trên nếu muốn gửi lại.</p>}
          <p className="mt-3 text-muted">Thư gửi lần lượt từng người, không thể thu hồi sau khi gửi.</p>
        </Modal>
      )}
    </Panel>
  );
}
