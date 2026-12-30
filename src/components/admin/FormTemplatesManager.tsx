"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "./AdminClubContext";
import { ActionMenu } from "./ui/ActionMenu";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { CreatePanel } from "./ui/CreatePanel";
import { EmptyState } from "./ui/EmptyState";
import { Field, inputClass } from "./ui/Field";
import { Icon } from "./ui/Icon";
import { PageHeader } from "./ui/PageHeader";
import { Panel } from "./ui/Panel";
import { Toast } from "./ui/Toast";
import { NEW_QUESTION, QuestionList, SaveBar, type EditableQuestion } from "./recruitment/QuestionFields";
import { useListDetailFocus } from "./recruitment/useListDetailFocus";

type Template = { id: string; name: string; description: string | null; is_default: boolean };
type TemplateQuestion = EditableQuestion & { template_id: string };

export function FormTemplatesManager() {
  const supabase = getSupabaseClient();
  const { role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [questions, setQuestions] = useState<TemplateQuestion[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [opened, setOpened] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [dirty, setDirty] = useState(false);
  const [questionsState, setQuestionsState] = useState({ templateId: "", failed: false });
  const [questionsReload, setQuestionsReload] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const selected = templates.find((item) => item.id === selectedId) ?? null;
  const message = useCallback((value: string, failed = false) => { setError(failed ? value : ""); setNotice(failed ? "" : value); }, []);

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    setLoading(true);
    const { data, error: queryError } = await supabase.from("form_templates").select("id,name,description,is_default").order("is_default", { ascending: false }).order("name");
    if (queryError) { message(friendlyError(queryError, "Không tải được mẫu biểu mẫu."), true); setLoadFailed(true); setLoading(false); return; }
    const rows = (data ?? []) as Template[];
    setLoadFailed(false);
    setTemplates(rows);
    setSelectedId((current) => rows.some((item) => item.id === current) ? current : rows.find((item) => item.is_default)?.id ?? rows[0]?.id ?? "");
    setLoading(false);
  }, [supabase, message]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    let cancelled = false;
    async function loadQuestions() {
      if (!supabase || !selectedId) { setQuestions([]); return; }
      setDirty(false);
      const { data, error: queryError } = await supabase.from("form_template_questions").select("id,template_id,question_text,question_type,field_key,options,is_required,order_index").eq("template_id", selectedId).order("order_index");
      if (cancelled) return;
      if (queryError) message(friendlyError(queryError, "Không tải được câu hỏi của mẫu."), true); else setQuestions((data ?? []) as TemplateQuestion[]);
      setQuestionsState({ templateId: selectedId, failed: !!queryError });
    }
    void loadQuestions();
    return () => { cancelled = true; };
  }, [supabase, selectedId, questionsReload, message]);

  async function createTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !canWrite || !discardUnsaved()) return;
    const values = new FormData(event.currentTarget); const name = String(values.get("name") ?? "").trim();
    if (!name) return;
    setBusy(true);
    const { data, error: insertError } = await supabase.from("form_templates").insert({ name, is_default: templates.length === 0 }).select("id,name,description,is_default").single();
    setBusy(false);
    if (insertError) message(friendlyError(insertError, "Không tạo được mẫu biểu mẫu."), true); else { setTemplates((rows) => [...rows, data as Template]); setSelectedId(data.id); setOpened(true); setOpenId(null); setCreating(false); message("Đã tạo mẫu biểu mẫu."); }
  }

  async function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !selected || !canWrite) return;
    const values = new FormData(event.currentTarget); const payload = { name: String(values.get("name") ?? "").trim(), description: String(values.get("description") ?? "").trim() || null };
    if (!payload.name) return;
    setBusy(true); const { error: updateError } = await supabase.from("form_templates").update(payload).eq("id", selected.id); setBusy(false);
    if (updateError) message(friendlyError(updateError, "Không lưu được thông tin mẫu."), true); else { setTemplates((rows) => rows.map((item) => item.id === selected.id ? { ...item, ...payload } : item)); setEditingId(""); message("Đã lưu thông tin mẫu."); }
  }

  async function setDefault() {
    if (!supabase || !selected || !canWrite || selected.is_default) return;
    setBusy(true);
    const clear = await supabase.from("form_templates").update({ is_default: false }).eq("is_default", true);
    const set = clear.error ? null : await supabase.from("form_templates").update({ is_default: true }).eq("id", selected.id);
    setBusy(false);
    if (clear.error || set?.error) message(friendlyError(clear.error ?? set?.error, "Không đổi được mẫu mặc định."), true);
    else { setTemplates((rows) => rows.map((item) => ({ ...item, is_default: item.id === selected.id }))); message("Đã đặt làm mẫu mặc định."); }
  }

  async function addQuestion() {
    if (!supabase || !selected || !canWrite) return;
    const { data, error: insertError } = await supabase.from("form_template_questions").insert({ template_id: selected.id, question_text: NEW_QUESTION, question_type: "text", field_key: null, is_required: false, order_index: questions.length }).select("id,template_id,question_text,question_type,field_key,options,is_required,order_index").single();
    if (insertError) message(friendlyError(insertError, "Không thêm được câu hỏi."), true); else { setQuestions((rows) => [...rows, data as TemplateQuestion]); setOpenId(data.id); }
  }

  async function saveQuestions() {
    if (!supabase || !selected || !canWrite) return;
    const rows = [...questions].sort((a, b) => a.order_index - b.order_index);
    const payload = rows.map((question, index) => {
      const isChoice = question.question_type === "single_choice" || question.question_type === "multi_choice";
      const options = isChoice ? (question.options ?? []).map((option) => option.trim()).filter(Boolean) : null;
      return { question, index, options, isChoice };
    });
    if (payload.some(({ question, options, isChoice }) => !question.question_text.trim() || (isChoice && (options?.length ?? 0) < 2))) {
      message("Mỗi câu hỏi cần có nội dung; câu hỏi lựa chọn cần ít nhất hai lựa chọn.", true);
      return;
    }
    setBusy(true);
    const results = await Promise.all(payload.map(({ question, index, options }) => supabase.from("form_template_questions").update({
      question_text: question.question_text.trim(),
      question_type: question.question_type,
      field_key: question.field_key,
      options,
      is_required: question.is_required,
      order_index: index,
    }).eq("id", question.id)));
    const failed = results.find((result) => result.error)?.error;
    setBusy(false);
    if (failed) message(friendlyError(failed, "Không lưu được các câu hỏi."), true);
    else {
      setQuestions(payload.map(({ question, index, options }) => ({ ...question, question_text: question.question_text.trim(), options, order_index: index })));
      setDirty(false);
      message("Đã lưu các câu hỏi và thứ tự.");
    }
  }

  async function deleteQuestion(question: TemplateQuestion) {
    if (!supabase || !canWrite || !confirm("Xóa câu hỏi khỏi mẫu? Các biểu mẫu đã tạo từ mẫu không bị ảnh hưởng.")) return;
    const { error: deleteError } = await supabase.from("form_template_questions").delete().eq("id", question.id);
    if (deleteError) message(friendlyError(deleteError, "Không xóa được câu hỏi."), true); else { setQuestions((rows) => rows.filter((item) => item.id !== question.id).map((item, index) => ({ ...item, order_index: index }))); setOpenId(null); message("Đã xóa câu hỏi khỏi mẫu."); }
  }

  function patchQuestion(id: string, patch: Partial<TemplateQuestion>) { setQuestions((rows) => rows.map((item) => item.id === id ? { ...item, ...patch } : item)); setDirty(true); }

  async function moveQuestion(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const ordered = [...questions].sort((a, b) => a.order_index - b.order_index);
    const from = ordered.findIndex((question) => question.id === sourceId);
    const to = ordered.findIndex((question) => question.id === targetId);
    if (from < 0 || to < 0) return;
    ordered.splice(to, 0, ordered.splice(from, 1)[0]);
    const next = ordered.map((question, index) => ({ ...question, order_index: index }));
    setQuestions(next);
    setDirty(true);
  }

  function discardUnsaved() { return !dirty || confirm("Có câu hỏi đã sửa nhưng chưa lưu. Bỏ các thay đổi này?"); }

  function selectTemplate(id: string) {
    if (id !== selectedId) { if (!discardUnsaved()) return; setDirty(false); setOpenId(null); setEditingId(""); setSelectedId(id); }
    setOpened(true);
  }

  const detailRef = useListDetailFocus(opened ? selectedId : null, "template");
  const questionsLoading = questionsState.templateId !== selectedId;
  const sortedQuestions = [...questions].sort((a, b) => a.order_index - b.order_index);

  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <div className={opened ? "hidden lg:block" : ""}>
      <PageHeader title="Biểu mẫu" description="Chỉnh sửa câu hỏi mặc định. Mỗi form mới sẽ nhận bản sao của mẫu mặc định. Nếu mẫu thiếu họ tên hoặc email, hệ thống tự thêm hai trường bắt buộc này vào form." actions={canWrite && <Button variant="primary" icon="plus" onClick={() => setCreating(true)} aria-expanded={creating}>Mẫu mới</Button>} />
    </div>
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast>
      : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    <CreatePanel open={creating} title="Tạo mẫu mới" onClose={() => setCreating(false)}>
      <form onSubmit={createTemplate} className="space-y-4">
        <Field label="Tên mẫu"><input name="name" required placeholder="Ví dụ: Mẫu tuyển thành viên" className={inputClass} data-autofocus /></Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" loading={busy}>{busy ? "Đang tạo…" : "Tạo mẫu"}</Button><Button onClick={() => setCreating(false)}>Hủy</Button></div>
      </form>
    </CreatePanel>
    {loading ? <div role="status" aria-label="Đang tải mẫu biểu mẫu" className="grid gap-5 lg:grid-cols-[270px_minmax(0,1fr)]"><div className="h-48 animate-pulse rounded-xl bg-zinc-100" /><div className="h-72 animate-pulse rounded-xl bg-zinc-100" /></div>
    : !templates.length ? <Panel padded={false}>{loadFailed
      ? <EmptyState title="Chưa tải được mẫu biểu mẫu" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => { setError(""); void load(); }}>Tải lại</Button>} />
      : <EmptyState title="Chưa có mẫu biểu mẫu" description={canWrite ? "Tạo mẫu đầu tiên để dùng cho các vị trí tuyển." : undefined} action={canWrite && !creating && <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>Mẫu mới</Button>} />}</Panel>
    : <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Panel padded={false} className={`overflow-hidden ${opened ? "hidden lg:block" : ""}`}>
        <ul aria-label="Các mẫu biểu mẫu" className="divide-y divide-zinc-100">{templates.map((item) => <li key={item.id}><button type="button" id={`template-${item.id}`} aria-current={selectedId === item.id || undefined} onClick={() => selectTemplate(item.id)} className={`flex min-h-12 w-full items-center gap-2 px-4 py-3 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${selectedId === item.id ? "lg:bg-emerald-50" : "hover:bg-zinc-50"}`}><span className="min-w-0 flex-1 break-words font-semibold text-zinc-900 line-clamp-2">{item.name}</span>{item.is_default && <Badge tone="success">Mặc định</Badge>}<Icon name="chevron-right" className="shrink-0 text-zinc-400 lg:hidden" /></button></li>)}</ul>
      </Panel>
      {selected && <div ref={detailRef} tabIndex={-1} className={`min-w-0 space-y-4 outline-none ${opened ? "" : "hidden lg:block"}`}>
        <Button variant="ghost" className="-ml-3 -mb-2 lg:hidden" onClick={() => setOpened(false)}><Icon name="chevron-right" className="rotate-180" />Danh sách mẫu</Button>
        <CreatePanel open={editingId === selected.id} title="Sửa thông tin mẫu" onClose={() => setEditingId("")}>
          <form key={selected.id} onSubmit={saveTemplate} className="space-y-4">
            <Field label="Tên mẫu"><input name="name" required defaultValue={selected.name} className={inputClass} /></Field>
            <Field label="Mô tả"><textarea name="description" rows={2} defaultValue={selected.description ?? ""} className={inputClass} /></Field>
            <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" loading={busy}>Lưu thông tin</Button><Button onClick={() => setEditingId("")}>Hủy</Button></div>
          </form>
        </CreatePanel>
        <Panel title={<span className="break-words">{selected.name}</span>} padded={false} actions={canWrite && <>
          <ActionMenu size="sm" label="Khác" disabled={busy} items={[{ key: "edit", label: "Sửa tên, mô tả" }, ...(selected.is_default ? [] : [{ key: "default", label: "Đặt làm mặc định" }])]} onSelect={(key) => { if (key === "edit") setEditingId(selected.id); else void setDefault(); }} />
          <Button size="sm" icon="plus" disabled={questionsLoading || questionsState.failed} onClick={() => void addQuestion()}>Thêm câu hỏi</Button>
        </>}>
          <p className="border-b border-zinc-100 px-4 py-2.5 text-xs text-zinc-500 sm:px-5">{!questionsLoading && !questionsState.failed && `${questions.length} câu hỏi. `}Thay đổi chỉ áp dụng cho biểu mẫu tạo về sau.{selected.description && <span className="mt-1 block break-words text-zinc-600">{selected.description}</span>}</p>
          {questionsLoading
            ? <div role="status" aria-label="Đang tải câu hỏi" className="m-4 h-40 animate-pulse rounded-lg bg-zinc-100" />
            : questionsState.failed
              ? <EmptyState title="Chưa tải được câu hỏi" action={<Button icon="refresh" onClick={() => { setError(""); setQuestionsState({ templateId: "", failed: false }); setQuestionsReload((n) => n + 1); }}>Tải lại</Button>} />
              : <>
                {!questions.length
                  ? <p className="px-4 py-8 text-center text-sm text-zinc-500">Mẫu chưa có câu hỏi.{canWrite ? " Bấm “Thêm câu hỏi” để bắt đầu." : ""}</p>
                  : <QuestionList questions={sortedQuestions} canWrite={canWrite} openId={openId} onOpenChange={setOpenId} onPatch={patchQuestion} onDelete={(id) => { const target = questions.find((item) => item.id === id); if (target) void deleteQuestion(target); }} onMove={(source, target) => void moveQuestion(source, target)} />}
                {canWrite && <SaveBar dirty={dirty} busy={busy} onSave={() => void saveQuestions()} />}
              </>}
        </Panel>
      </div>}
    </div>}
  </section>;
}
