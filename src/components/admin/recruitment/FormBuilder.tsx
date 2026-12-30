"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { Button } from "../ui/Button";
import { CreatePanel } from "../ui/CreatePanel";
import { Field, inputClass } from "../ui/Field";
import { Panel } from "../ui/Panel";
import { NEW_QUESTION, QuestionList, SaveBar, type EditableQuestion } from "./QuestionFields";

export type { QuestionType } from "./QuestionFields";
export type Question = EditableQuestion;
type TemplateOption = { id: string; name: string; is_default: boolean };
export const interviewAvailabilityQuestion = "Thời gian có thể tham gia phỏng vấn";
type Props = { positionId: string; form: { id: string; name: string; description: string | null; source_template_id: string | null } | null; questions: Question[]; canWrite: boolean; dirty: boolean; onSuccess: (message: string) => void; onFormChange: (form: Props["form"]) => void; onQuestionsChange: (questions: Question[]) => void; onError: (message: string) => void; onDirtyChange?: (dirty: boolean) => void };

export function FormBuilder({ positionId, form, questions, canWrite, dirty, onSuccess, onFormChange, onQuestionsChange, onError, onDirtyChange }: Props) {
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const supabase = getSupabaseClient();

  useEffect(() => {
    let cancelled = false;
    async function loadTemplates() {
      if (!supabase) return;
      const { data, error } = await supabase.from("form_templates").select("id,name,is_default").order("name");
      if (cancelled) return;
      if (error) onError(friendlyError(error, "Không tải được danh sách template biểu mẫu."));
      else {
        const rows = (data ?? []) as TemplateOption[];
        setTemplates(rows);
        setSelectedTemplateId((current) => rows.some((row) => row.id === current) ? current : rows.find((row) => row.id === form?.source_template_id)?.id ?? rows.find((row) => row.is_default)?.id ?? rows[0]?.id ?? "");
      }
    }
    void loadTemplates();
    return () => { cancelled = true; };
  }, [supabase, onError, form?.source_template_id]);

  async function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!canWrite || !supabase) return;
    const values = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const payload = { name: String(values.get("name") ?? "").trim(), description: String(values.get("description") ?? "").trim() || null };
      let savedForm: NonNullable<Props["form"]>;
      if (!form) {
        const templateId = selectedTemplateId;
        if (!templateId || !templates.some((template) => template.id === templateId)) throw new Error("Hãy chọn template cho biểu mẫu.");
        const { data, error } = await supabase.rpc("create_application_form_from_template", {
          p_position_id: positionId,
          p_template_id: templateId,
          p_name: payload.name,
          p_description: payload.description,
        });
        if (error) throw error;
        const created = data as unknown as { form: NonNullable<Props["form"]>; questions: Question[] };
        if (!created?.form?.id || !Array.isArray(created.questions)) throw new Error("Máy chủ không trả đủ dữ liệu biểu mẫu vừa tạo.");
        savedForm = created.form;
        onQuestionsChange(created.questions);
      } else {
        const { data, error } = await supabase.from("application_forms").update(payload).eq("id", form.id).select("id,name,description,source_template_id").single();
        if (error) throw error;
        savedForm = data;
      }
      onFormChange(savedForm);
      setRenaming(false);
      onSuccess(form ? "Đã lưu biểu mẫu." : "Đã tạo biểu mẫu.");
    } catch (error) {
      onError(friendlyError(error, "Không lưu được biểu mẫu."));
    }
    finally { setSaving(false); }
  }

  async function deleteForm() {
    if (!form || !supabase || !confirm("Xóa biểu mẫu và toàn bộ câu hỏi trong biểu mẫu này?")) return;
    const { data: savedQuestions, error: questionLoadError } = await supabase.from("form_questions").select("id").eq("form_id", form.id);
    if (questionLoadError) { onError(friendlyError(questionLoadError, "Không kiểm tra được câu hỏi của biểu mẫu.")); return; }
    const questionIds = (savedQuestions ?? []).map((question) => question.id);
    if (questionIds.length) {
      const { count, error } = await supabase.from("application_answers").select("id", { count: "exact", head: true }).in("question_id", questionIds);
      if (error) { onError(friendlyError(error, "Không kiểm tra được câu trả lời của biểu mẫu.")); return; }
      if (count) { onError("Biểu mẫu đã có câu trả lời. Không thể xóa để bảo toàn dữ liệu ứng viên."); return; }
    }
    const { error } = await supabase.from("application_forms").delete().eq("id", form.id);
    if (error) onError(friendlyError(error, "Không xóa được biểu mẫu.")); else { onFormChange(null); onQuestionsChange([]); setOpenId(null); setRenaming(false); onDirtyChange?.(false); onSuccess("Đã xóa biểu mẫu."); }
  }

  async function addQuestion() {
    if (!form || !supabase) return;
    const { data, error } = await supabase.from("form_questions").insert({ form_id: form.id, question_text: NEW_QUESTION, question_type: "text", field_key: null, is_required: false, order_index: questions.length }).select("id,question_text,question_type,field_key,options,is_required,order_index").single();
    if (error) onError(friendlyError(error, "Không thêm được câu hỏi.")); else { onQuestionsChange([...questions, data as Question]); setOpenId((data as Question).id); }
  }

  async function saveQuestions() {
    if (!form || !supabase || !canWrite) return;
    const rows = [...questions].sort((a, b) => {
      const aIsAvailability = a.question_text.trim() === interviewAvailabilityQuestion;
      const bIsAvailability = b.question_text.trim() === interviewAvailabilityQuestion;
      return Number(aIsAvailability) - Number(bIsAvailability) || a.order_index - b.order_index;
    });
    const payload = rows.map((question, index) => {
      const isChoice = question.question_type === "single_choice" || question.question_type === "multi_choice";
      const options = isChoice ? (question.options ?? []).map((option) => option.trim()).filter(Boolean) : null;
      return { question, index, options, isChoice };
    });
    const invalidQuestion = payload.find(({ question, options, isChoice }) => !question.question_text.trim() || (isChoice && (options?.length ?? 0) < 2));
    if (invalidQuestion) {
      onError("Mỗi câu hỏi cần có nội dung; câu hỏi lựa chọn cần ít nhất hai lựa chọn có nội dung.");
      return;
    }
    setSaving(true);
    try {
      const { error: failed } = await supabase.rpc("save_application_form_questions", {
        p_form_id: form.id,
        p_questions: payload.map(({ question, index, options }) => ({
          id: question.id,
          question_text: question.question_text.trim(),
          question_type: question.question_type,
          options,
          is_required: question.is_required,
          order_index: index,
        })),
      });
      if (failed) onError(friendlyError(failed, "Không lưu được câu hỏi."));
      else {
        onQuestionsChange(payload.map(({ question, index, options }) => ({ ...question, question_text: question.question_text.trim(), options, order_index: index })));
        onError("");
        onDirtyChange?.(false);
        onSuccess("Đã lưu các câu hỏi và thứ tự.");
      }
    } catch (error) {
      onError(friendlyError(error, "Không lưu được câu hỏi."));
    } finally {
      setSaving(false);
    }
  }

  async function deleteQuestion(id: string) {
    if (!supabase || !confirm("Xóa câu hỏi này?")) return;
    const { count, error: answerError } = await supabase.from("application_answers").select("id", { count: "exact", head: true }).eq("question_id", id);
    if (answerError) { onError(friendlyError(answerError, "Không kiểm tra được câu trả lời của câu hỏi.")); return; }
    if (count) { onError("Câu hỏi đã có câu trả lời. Không thể xóa để bảo toàn dữ liệu ứng viên."); return; }
    const { error } = await supabase.from("form_questions").delete().eq("id", id);
    if (error) { onError(friendlyError(error, "Không xóa được câu hỏi.")); return; }
    const next = questions.filter((question) => question.id !== id).map((question, index) => ({ ...question, order_index: index }));
    onQuestionsChange(next);
    if (openId === id) setOpenId(null);
    onSuccess("Đã xóa câu hỏi.");
  }

  async function moveQuestion(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const next = [...questions];
    const from = next.findIndex((question) => question.id === sourceId);
    const to = next.findIndex((question) => question.id === targetId);
    if (from < 0 || to < 0) return;
    next.splice(to, 0, next.splice(from, 1)[0]);
    const ordered = next.map((question, index) => ({ ...question, order_index: index }));
    onQuestionsChange(ordered);
    onDirtyChange?.(true);
  }

  function patchQuestion(id: string, patch: Partial<Question>) {
    onQuestionsChange(questions.map((question) => question.id === id ? { ...question, ...patch } : question));
    onDirtyChange?.(true);
  }

  const editableQuestions = [...questions]
    .filter((question) => question.question_text.trim() !== interviewAvailabilityQuestion)
    .sort((a, b) => a.order_index - b.order_index);

  if (!form) return <Panel title="Tạo biểu mẫu">
    {!canWrite ? <p className="text-sm text-zinc-600">Vị trí này chưa có biểu mẫu.</p>
      : <form key={positionId} onSubmit={saveForm} className="space-y-4">
        <Field label="Tạo từ mẫu" hint="Câu hỏi được sao chép sang; sửa mẫu về sau không ảnh hưởng biểu mẫu này."><select required value={selectedTemplateId} onChange={(event) => setSelectedTemplateId(event.target.value)} className={inputClass}><option value="">{templates.length ? "Chọn mẫu" : "Chưa có mẫu, hãy tạo ở mục Biểu mẫu"}</option>{templates.map((template) => <option key={template.id} value={template.id}>{template.name}{template.is_default ? " (mặc định)" : ""}</option>)}</select></Field>
        <Field label="Tên biểu mẫu"><input name="name" required placeholder="Ví dụ: Đơn ứng tuyển ban Nội dung" className={inputClass} /></Field>
        <Field label="Mô tả"><textarea name="description" rows={2} className={inputClass} /></Field>
        <Button type="submit" variant="primary" loading={saving}>{saving ? "Đang tạo…" : "Tạo biểu mẫu"}</Button>
      </form>}
  </Panel>;

  return <div className="space-y-4">
    <CreatePanel open={renaming} title="Sửa thông tin biểu mẫu" onClose={() => setRenaming(false)}>
      <form key={form.id} onSubmit={saveForm} className="space-y-4">
        <Field label="Tên biểu mẫu"><input name="name" required defaultValue={form.name} className={inputClass} /></Field>
        <Field label="Mô tả"><textarea name="description" rows={2} defaultValue={form.description ?? ""} className={inputClass} /></Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" loading={saving}>{saving ? "Đang lưu…" : "Lưu biểu mẫu"}</Button>
          <Button onClick={() => setRenaming(false)}>Hủy</Button>
          <Button variant="danger" icon="trash" className="sm:ml-auto" onClick={() => void deleteForm()}>Xóa biểu mẫu</Button>
        </div>
      </form>
    </CreatePanel>
    <Panel title={<span className="break-words">{form.name}</span>} padded={false} actions={canWrite && <>
      <Button size="sm" icon="edit" aria-expanded={renaming} onClick={() => setRenaming(true)}>Sửa thông tin</Button>
      <Button size="sm" icon="plus" onClick={() => void addQuestion()}>Thêm câu hỏi</Button>
    </>}>
      <p className="border-b border-zinc-100 px-4 py-2.5 text-xs text-zinc-500 sm:px-5">{editableQuestions.length} câu hỏi. Ca phỏng vấn đang mở tự hiện ở cuối biểu mẫu ứng viên.</p>
      {!editableQuestions.length
        ? <p className="px-4 py-8 text-center text-sm text-zinc-500">Chưa có câu hỏi.{canWrite ? " Bấm “Thêm câu hỏi” để bắt đầu." : ""}</p>
        : <QuestionList questions={editableQuestions} canWrite={canWrite} hideFieldMapping openId={openId} onOpenChange={setOpenId} onPatch={patchQuestion} onDelete={(id) => void deleteQuestion(id)} onMove={(source, target) => void moveQuestion(source, target)} />}
      {canWrite && <SaveBar dirty={dirty} busy={saving} onSave={() => void saveQuestions()} />}
    </Panel>
  </div>;
}
