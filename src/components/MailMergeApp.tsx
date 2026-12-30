"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { EmailEditor } from "./email/EmailEditor";
import { VariableSidebar } from "./email/VariableSidebar";
import { ConnectGoogleMailButton, type GmailMessage } from "./email/ConnectGoogleMailButton";
import { ImageImport, ImportPanel } from "./data/ImportPanel";
import { RecipientsTable } from "./data/RecipientsTable";
import { SendControls } from "./campaign/SendControls";
import { PreviewPanel } from "./campaign/PreviewPanel";
import { interpolateSubject, interpolateTemplate, type EmailImageAsset } from "../lib/email/template";
import type { ParsedData } from "../lib/files/parse";

import { useAuth } from "../hooks/useAuth";
import { useTemplates } from "../hooks/useTemplates";
import { useSender } from "../hooks/useSender";

import { SetupGuide } from "./auth/SetupGuide";
import { useCurrentAdminClub } from "./admin/AdminClubContext";
import { MAIL_RECIPIENTS_READY, takeMailRecipients } from "./admin/adminClient";
import { Button } from "./admin/ui/Button";
import { Drawer, drawerActions } from "./admin/ui/Drawer";
import { Field, inputClass } from "./admin/ui/Field";
import { Modal } from "./admin/ui/Modal";
import { PageHeader } from "./admin/ui/PageHeader";
import { Panel } from "./admin/ui/Panel";
import { Toast } from "./admin/ui/Toast";

export function MailMergeApp() {
  const {
    session,
    loading,
    supabaseConfigured,
    lastError: authError,
  } = useAuth();
  const { id: clubId } = useCurrentAdminClub();

  const {
    subject,
    setSubject,
    html,
    setHtml,
    rows,
    setRows,
    selectedId,
    setSelectedId,
    templates,
    selectedTemplate,
    handleCreateTemplate,
    handleDeleteTemplate,
    handleTemplateSelect,
  } = useTemplates(clubId);

  // Kết quả kết nối Gmail và gửi thử: báo nổi ở đáy màn hình.
  const [message, setMessage] = useState<GmailMessage | null>(null);
  const [incoming, setIncoming] = useState<ParsedData | null>(null);
  const [templateDialog, setTemplateDialog] = useState<"create" | "delete" | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importedImage, setImportedImage] = useState<EmailImageAsset | null>(null);
  const [variableValues, setVariableValues] = useState<Record<string, string>>({});
  const [insertVariable, setInsertVariable] = useState<
    (variable: string) => void
  >(() => () => undefined);

  const selectedRecipient = useMemo(
    () => rows.find((row) => row.__id === selectedId) ?? null,
    [rows, selectedId]
  );

  const variables = useMemo(() => {
    const sample = rows[0];
    if (!sample) return [];
    return Object.keys(sample).filter((key) => !key.startsWith("__"));
  }, [rows]);

  // Giá trị nhập tay chỉ dùng cho biến không có trong danh sách: biến có cột riêng thì mỗi người một giá trị.
  const overrides = useMemo(
    () => Object.fromEntries(Object.entries(variableValues).filter(([key, value]) => value !== "" && !variables.includes(key))),
    [variableValues, variables]
  );

  const {
    sending,
    progress,
    sendingError,
    canSendBulk,
    handleSend,
    handleSendSelf,
  } = useSender({
    session,
    supabaseConfigured,
    clubId,
    rows,
    setRows,
    subject,
    html,
    importedImage,
    variableValues: overrides,
  });

  const lastError = authError || sendingError;

  const handleInsertVariableReady = useCallback(
    (insert: (text: string) => void) => {
      setInsertVariable(() => (variable: string) =>
        insert(`{{${variable}}}`)
      );
    },
    []
  );

  const handleDataParsed = useCallback((data: ParsedData) => {
    if (sending) {
      setImportError("Đang gửi thư nên chưa nhận danh sách mới. Hãy chờ gửi xong rồi chọn lại.");
      return;
    }
    setImportError(null);
    const emailColumn = data.columns.find((column) => column === "email") ?? data.columns.find((column) => column.toLowerCase() === "email");
    if (!emailColumn) {
      setRows([]);
      setSelectedId(null);
      setImportError("File phải có cột 'email' để gửi.");
      return;
    }
    // Phần gửi đọc cột tên `email`, nên cột "Email" hay "EMAIL" được đổi về đúng tên này.
    const hydratedRows = data.rows.map(({ [emailColumn]: email, ...rest }, index) => ({
      email,
      ...rest,
      __id: `${index}-${Date.now()}`,
      __status: "pending" as const,
    }));
    setRows(hydratedRows);
    setSelectedId(hydratedRows[0]?.__id ?? null);
  }, [sending, setRows, setSelectedId]);

  // Nhận danh sách gửi từ màn Đơn ứng tuyển (tab này có thể chưa mở hoặc đang giữ sẵn dữ liệu).
  const receive = useRef(() => {});
  useEffect(() => {
    receive.current = () => {
      const data = takeMailRecipients(clubId);
      if (!data) return;
      if (rows.length && !sending) setIncoming(data);
      else handleDataParsed(data);
    };
  });
  useEffect(() => {
    const handler = () => receive.current();
    // Chờ một nhịp: useTemplates xóa danh sách khi vừa mở, nhận sớm hơn sẽ bị xóa mất.
    const timer = window.setTimeout(handler, 0);
    window.addEventListener(MAIL_RECIPIENTS_READY, handler);
    return () => { window.clearTimeout(timer); window.removeEventListener(MAIL_RECIPIENTS_READY, handler); };
  }, []);

  const preview = useMemo(() => {
    if (!selectedRecipient) return { subject, html };
    const values = { ...selectedRecipient, ...overrides };
    return { subject: interpolateSubject(subject, values), html: interpolateTemplate(html, values) };
  }, [subject, html, selectedRecipient, overrides]);

  async function sendSelf() {
    const sentTo = await handleSendSelf(selectedRecipient);
    if (sentTo) setMessage({ tone: "success", text: `Đã gửi email test thành công đến: ${sentTo}` });
  }

  function createTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (!name) return;
    handleCreateTemplate(name);
    setTemplateDialog(null);
  }

  if (!supabaseConfigured) {
    return <SetupGuide />;
  }

  if (loading) {
    return <div role="status" aria-label="Đang tải" className="space-y-4">{[0, 1, 2, 3].map((index) => <div key={index} className="h-20 animate-pulse rounded-lg bg-wash" />)}</div>;
  }

  if (!session) {
    return null;
  }

  return (
    <section className="max-lg:[&_button]:min-h-11">
      <PageHeader
        title="Gửi mail"
        description="Chọn người nhận, soạn thư, xem trước rồi gửi."
        actions={<ConnectGoogleMailButton onMessage={setMessage} />}
      />
      {message && <Toast tone={message.tone} onClose={() => setMessage(null)}>{message.text}</Toast>}

      <div className="grid gap-x-9 gap-y-8 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <Panel title="1. Người nhận" padded={false} actions={rows.length ? <span className="text-[14px] text-muted">{rows.length} người</span> : null}>
            <ImportPanel onDataParsed={handleDataParsed} clubId={clubId} externalError={importError} compact={rows.length > 0} />
            {rows.length > 0 && <RecipientsTable rows={rows} selectedId={selectedId} onSelect={setSelectedId} />}
          </Panel>

          <Panel
            title="2. Soạn thư"
            actions={
              <>
                {templates.length > 0 && (
                  <select
                    aria-label="Chọn template"
                    className="h-8 w-40 rounded-lg border border-line-strong bg-white px-2 text-[14px] outline-none focus:border-primary focus:ring-3 focus:ring-bit-blue/20 max-lg:h-11 max-lg:text-base"
                    value={selectedTemplate ?? ""}
                    onChange={(event) => handleTemplateSelect(event.target.value)}
                  >
                    <option value="">Chọn template</option>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>{template.name}</option>
                    ))}
                  </select>
                )}
                {selectedTemplate && <Button variant="danger" size="sm" icon="trash" aria-label="Xóa template" title="Xóa template" onClick={() => setTemplateDialog("delete")} />}
                <Button variant="ghost" size="sm" icon="plus" onClick={() => setTemplateDialog("create")}>Thêm template</Button>
              </>
            }
          >
            <div className="space-y-5">
              <Field label="Tiêu đề email">
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Ví dụ: Thư mời tham dự sự kiện {{Name}}"
                  className={inputClass}
                />
              </Field>
              <div>
                <p className="mb-[5px] text-[14px] font-semibold">Nội dung thư</p>
                <EmailEditor value={html} onChange={setHtml} onInsertVariableReady={handleInsertVariableReady} />
              </div>
              <VariableSidebar variables={variables} dataValues={selectedRecipient ?? {}} values={variableValues} onValuesChange={setVariableValues} onInsert={insertVariable} />
              <ImageImport image={importedImage} onChange={setImportedImage} />
            </div>
          </Panel>
        </div>

        {/* Dính khi cuộn, cao tối đa bằng màn hình: khung xem trước co lại để nút gửi luôn trong tầm nhìn. */}
        <div className="min-w-0 max-lg:space-y-4 lg:sticky lg:top-3 lg:flex lg:max-h-[calc(100dvh-1.5rem)] lg:flex-col lg:self-start">
          <PreviewPanel html={preview.html} subject={preview.subject} recipient={selectedRecipient} importedImage={importedImage} />
          <SendControls
            rows={rows}
            subject={subject}
            html={html}
            canSendBulk={canSendBulk}
            progress={progress}
            sending={sending}
            errorMessage={lastError}
            onSendBulk={(targets) => void handleSend(targets)}
            onSendSelf={() => void sendSelf()}
          />
        </div>
      </div>

      <Drawer open={templateDialog === "create"} title="Thêm template" onClose={() => setTemplateDialog(null)}>
        <form onSubmit={createTemplate}>
          <Field label="Tên template?"><input name="name" required className={inputClass} /></Field>
          <div className={drawerActions}>
            <Button type="submit" variant="primary">Thêm template</Button>
            <Button onClick={() => setTemplateDialog(null)}>Hủy</Button>
          </div>
        </form>
      </Drawer>
      {templateDialog === "delete" && (
        <Modal title="Xóa template này?" onClose={() => setTemplateDialog(null)} footer={<>
          <Button data-autofocus="" onClick={() => setTemplateDialog(null)}>Hủy</Button>
          <Button variant="danger-solid" onClick={() => { handleDeleteTemplate(); setTemplateDialog(null); }}>Xóa template</Button>
        </>}>{templates.find((template) => template.id === selectedTemplate)?.name}</Modal>
      )}
      {incoming && (
        <Modal title="Gửi mail" onClose={() => setIncoming(null)} footer={<>
          <Button data-autofocus="" onClick={() => setIncoming(null)}>Hủy</Button>
          <Button variant="primary" onClick={() => { handleDataParsed(incoming); setIncoming(null); }}>Tiếp tục</Button>
        </>}>{`Gửi mail đang có ${rows.length} người nhận. Thay bằng ${incoming.rows.length} người vừa chọn?`}</Modal>
      )}
    </section>
  );
}
