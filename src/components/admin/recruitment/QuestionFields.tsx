"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ActionBar } from "../ui/ActionBar";
import { Button } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { checkClass, Field, inputClass } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Modal } from "../ui/Modal";
import { Notice } from "../ui/Notice";

export type QuestionType = "text" | "long_text" | "single_choice" | "multi_choice" | "number" | "date";
export type ApplicantFieldKey = "full_name" | "email" | "phone" | "student_code" | "class_name" | "facebook_url";
/** Chỗ cho câu hỏi mới: sau câu cuối. Không đếm số câu, vì xóa một câu thì số thứ tự trong DB còn trống chỗ đó. */
export const nextOrderIndex = (rows: { order_index: number }[]) => Math.max(-1, ...rows.map((row) => row.order_index)) + 1;

export type EditableQuestion = { id: string; question_text: string; question_type: QuestionType; field_key: ApplicantFieldKey | null; options: string[] | null; is_required: boolean; order_index: number };
import { OTHER_OPTION } from "./otherOption";
export { OTHER_OPTION };

type Props = {
  question: EditableQuestion;
  disabled: boolean;
  hideFieldMapping: boolean;
  onChange: (question: EditableQuestion) => void;
};

export const NEW_QUESTION = "Câu hỏi mới";

const types: { value: QuestionType; label: string }[] = [
  { value: "text", label: "Trả lời ngắn" }, { value: "long_text", label: "Trả lời dài" },
  { value: "single_choice", label: "Chọn một" }, { value: "multi_choice", label: "Chọn nhiều" },
  { value: "number", label: "Số" }, { value: "date", label: "Ngày" },
];
const typeLabel = (type: QuestionType) => types.find((item) => item.value === type)?.label ?? type;

function QuestionFields({ question, disabled, hideFieldMapping, onChange }: Props) {
  const isChoice = question.question_type === "single_choice" || question.question_type === "multi_choice";
  const options = question.options ?? [];
  const realOptionCount = options.filter((option) => option !== OTHER_OPTION).length;
  // Thêm lựa chọn rồi đưa con trỏ vào ô mới: gõ liên tục bằng phím Enter.
  function addOption() {
    onChange({ ...question, options: [...options, ""] });
    requestAnimationFrame(() => document.getElementById(`option-${question.id}-${options.length}`)?.focus());
  }

  return <div className="grid gap-4 sm:grid-cols-2">
    <Field label="Nội dung câu hỏi" className="sm:col-span-2"><input data-autofocus={question.question_text === NEW_QUESTION ? "" : undefined} onFocus={(event) => { if (event.target.value === NEW_QUESTION) event.target.select(); }} value={question.question_text} disabled={disabled} onChange={(event) => onChange({ ...question, question_text: event.target.value })} className={inputClass} /></Field>
    {!hideFieldMapping && <Field label="Lưu câu trả lời"><select value={question.field_key ?? ""} disabled={disabled} onChange={(event) => { const field_key = (event.target.value || null) as ApplicantFieldKey | null; onChange({ ...question, field_key }); }} className={inputClass}><option value="">Câu trả lời riêng</option><option value="full_name">Họ và tên → hồ sơ ứng viên</option><option value="email">Email → hồ sơ ứng viên</option><option value="phone">Số điện thoại → hồ sơ ứng viên</option><option value="student_code">Mã sinh viên → hồ sơ ứng viên</option><option value="class_name">Lớp → hồ sơ ứng viên</option><option value="facebook_url">Link Facebook → hồ sơ ứng viên</option></select></Field>}
    <Field label="Loại câu hỏi"><select value={question.question_type} disabled={disabled} onChange={(event) => { const question_type = event.target.value as QuestionType; onChange({ ...question, question_type, options: ["single_choice", "multi_choice"].includes(question_type) ? question.options?.length ? question.options : ["", ""] : null }); }} className={inputClass}>{types.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></Field>
    <label className="flex min-h-10 items-center gap-2 self-end max-lg:min-h-[46px]"><input type="checkbox" checked={question.is_required} disabled={disabled} onChange={(event) => onChange({ ...question, is_required: event.target.checked })} className={checkClass} />Bắt buộc trả lời</label>
    {isChoice && <div className="sm:col-span-2">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-[14px] font-semibold">Các lựa chọn</span>{!disabled && <div className="flex flex-wrap gap-2"><Button size="sm" icon="plus" className="max-lg:min-h-11" onClick={addOption}>Thêm lựa chọn</Button>{!options.includes(OTHER_OPTION) && <Button size="sm" icon="plus" className="max-lg:min-h-11" onClick={() => onChange({ ...question, options: [...options, OTHER_OPTION] })}>Mục khác</Button>}</div>}</div>
      <ul className="space-y-2">{options.map((option, optionIndex) => option === OTHER_OPTION
        ? <li key={option} className="flex min-h-10 items-center gap-2"><span className="w-5 text-right text-xs tabular-nums text-muted">{optionIndex + 1}</span><span className="font-medium">Mục khác</span><span className="min-w-0 flex-1 text-xs text-muted">Cho phép nhập câu trả lời ngắn</span>{!disabled && <Button variant="danger" size="sm" className="ml-auto max-lg:min-h-11" onClick={() => onChange({ ...question, options: options.filter((item) => item !== OTHER_OPTION) })}>Xóa</Button>}</li>
        : <li key={optionIndex} className="flex items-center gap-2"><span className="w-5 text-right text-xs tabular-nums text-muted">{optionIndex + 1}</span><input id={`option-${question.id}-${optionIndex}`} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addOption(); } }} aria-label={`Lựa chọn ${optionIndex + 1}`} placeholder={`Nhập lựa chọn ${optionIndex + 1}`} value={option} disabled={disabled} onChange={(event) => onChange({ ...question, options: options.map((item, itemIndex) => itemIndex === optionIndex ? event.target.value : item) })} className={`${inputClass} min-w-0 flex-1`} />{!disabled && <Button variant="danger" icon="close" aria-label={`Xóa lựa chọn ${optionIndex + 1}`} disabled={realOptionCount <= 2} onClick={() => onChange({ ...question, options: options.filter((_, itemIndex) => itemIndex !== optionIndex) })} />}</li>)}</ul>
      {options.filter((option) => option.trim() && option !== OTHER_OPTION).length < 2 && <p className="mt-2 text-xs text-muted">Thêm ít nhất hai lựa chọn có nội dung.</p>}
    </div>}
  </div>;
}

/** Biểu mẫu như ứng viên thấy: câu thông tin liên hệ trước, câu hỏi riêng sau (cùng thứ tự với ApplyForm). Chỉ để nhìn, không điền được. */
function FormPreview({ questions }: { questions: EditableQuestion[] }) {
  const shown = [...questions.filter((question) => question.field_key), ...questions.filter((question) => !question.field_key)];
  return <section aria-labelledby="form-preview-title" className="mt-4 max-h-[calc(100dvh-2.5rem)] self-start overflow-y-auto rounded-lg border border-line p-5 max-xl:hidden xl:sticky xl:top-5">
    <h2 id="form-preview-title" className="mb-4 text-lg font-bold leading-snug">Xem trước</h2>
    <div inert className="space-y-4">{shown.map((question) => {
      const isChoice = question.question_type === "single_choice" || question.question_type === "multi_choice";
      return <div key={question.id}>
        <p className="mb-1.5 break-words text-[14px] font-semibold">{question.question_text.trim() || "Chưa có nội dung"}{question.is_required && <span className="text-danger"> *</span>}</p>
        {isChoice
          ? <ul className="space-y-1.5">{(question.options ?? []).filter((option) => option.trim()).map((option, index) => <li key={index} className="flex items-start gap-2 text-[14px]"><span className={`mt-1 size-3.5 shrink-0 border border-line-strong ${question.question_type === "single_choice" ? "rounded-full" : "rounded-sm"}`} /><span className="min-w-0 break-words">{option === OTHER_OPTION ? "Mục khác" : option}</span></li>)}</ul>
          : <span className={`block rounded-lg border border-line-strong ${question.question_type === "long_text" ? "h-20" : "h-10"}`} />}
      </div>;
    })}</div>
  </section>;
}

type ListProps = {
  /** Đã sắp theo thứ tự hiển thị. */
  questions: EditableQuestion[];
  canWrite: boolean;
  hideFieldMapping?: boolean;
  openId: string | null;
  busy: boolean;
  /** Lỗi hiện ngay trong ngăn kéo đang mở, cạnh nút Lưu. */
  error: string | null;
  onOpenChange: (id: string | null) => void;
  onPatch: (id: string, question: EditableQuestion) => void;
  onDelete: (id: string) => void;
  onMove: (sourceId: string, targetId: string) => void;
  onSave: () => void;
};

/** Danh sách câu hỏi: bấm một dòng để sửa trong ngăn kéo (Xóa chỉ nằm ở đó), nút lên/xuống hoặc kéo thả để đổi thứ tự. */
export function QuestionList({ questions, canWrite, hideFieldMapping = false, openId, busy, error, onOpenChange, onPatch, onDelete, onMove, onSave }: ListProps) {
  const [dragged, setDragged] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const moving = useRef<{ id: string; tops: Map<string, number>; button: HTMLButtonElement | null } | null>(null);

  function move(sourceId: string, targetId: string, button: HTMLButtonElement | null) {
    if (sourceId === targetId) return;
    moving.current = { id: sourceId, button, tops: new Map([...(list.current?.children ?? [])].map((row) => [row.id, row.getBoundingClientRect().top])) };
    onMove(sourceId, targetId);
  }

  // Dòng đã nằm ở chỗ mới: cho nó trượt từ chỗ cũ sang, rồi trả focus về nút vừa bấm (nút bị khóa ở đầu/cuối thì về dòng câu hỏi).
  useLayoutEffect(() => {
    const moved = moving.current;
    moving.current = null;
    if (!moved || !list.current) return;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const rows = [...list.current.children];
      rows.forEach((row) => row.getAnimations().forEach((animation) => animation.cancel()));
      const shifts = rows.map((row) => (moved.tops.get(row.id) ?? 0) - row.getBoundingClientRect().top);
      rows.forEach((row, index) => {
        if (!shifts[index] || !moved.tops.has(row.id)) return;
        const zIndex = row.id === `question-${moved.id}` ? 1 : 0;
        row.animate([{ transform: `translateY(${shifts[index]}px)`, zIndex }, { transform: "none", zIndex }], { duration: 180, easing: "cubic-bezier(.23,1,.32,1)" });
      });
    }
    if (moved.button) (moved.button.disabled ? document.getElementById(`toggle-${moved.id}`) : moved.button)?.focus();
  }, [questions]);

  const openIndex = questions.findIndex((question) => question.id === openId);
  const current = questions[openIndex];
  return <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)] xl:gap-8">
    <ol ref={list} className="divide-y divide-line self-start border-b border-line">{questions.map((question, index) => {
      const arrow = (label: string, icon: "arrow-up" | "arrow-down", target: EditableQuestion | undefined) => <Button variant="ghost" icon={icon} className="relative z-1" aria-label={label} disabled={!target} onClick={(event) => { if (target) move(question.id, target.id, event.currentTarget); }} />;
      return <li key={question.id} id={`question-${question.id}`} draggable={canWrite} onDragStart={() => setDragged(question.id)} onDragEnd={() => setDragged(null)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (dragged) move(dragged, question.id, null); setDragged(null); }} className={`relative bg-white ${dragged === question.id ? "opacity-50" : ""}`}>
        <div className="relative -mx-3 flex items-center rounded-lg px-3 py-2.5 transition-colors duration-100 hover:bg-canvas">
          <span className="w-9 shrink-0 tabular-nums text-muted lg:w-11">{index + 1}</span>
          {/* Vùng bấm phủ cả dòng; nút lên/xuống và tay kéo nằm trên vùng này. */}
          <button type="button" id={`toggle-${question.id}`} aria-haspopup="dialog" onClick={() => onOpenChange(question.id)} className="min-w-0 flex-1 py-0.5 pr-2 text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary">
            <span className={`break-words font-semibold line-clamp-2 ${question.question_text.trim() ? "text-ink" : "text-muted"}`}>{question.question_text.trim() || "Chưa có nội dung"}</span>
            <span className="block text-[14px] text-muted">{typeLabel(question.question_type)}{question.is_required && " · Bắt buộc"}</span>
          </button>
          {canWrite && <>
            <span aria-hidden="true" title="Kéo để sắp xếp" className="relative z-1 cursor-grab p-2 text-muted active:cursor-grabbing max-lg:hidden"><Icon name="grip" size={18} /></span>
            {arrow(`Chuyển câu ${index + 1} lên`, "arrow-up", questions[index - 1])}
            {arrow(`Chuyển câu ${index + 1} xuống`, "arrow-down", questions[index + 1])}
          </>}
          <Icon name={canWrite ? "edit" : "chevron-right"} size={18} className="mx-2.5 shrink-0 text-ink max-lg:mr-1" />
        </div>
      </li>;
    })}</ol>
    <FormPreview questions={questions} />
    <Drawer open={!!current} title={`Câu hỏi ${openIndex + 1}`} onClose={() => onOpenChange(null)}>
      {current && <form noValidate onSubmit={(event) => { event.preventDefault(); onSave(); }}>
        <QuestionFields question={current} disabled={!canWrite} hideFieldMapping={hideFieldMapping} onChange={(updated) => onPatch(current.id, updated)} />
        <div className={drawerActions}>
          {error && <Notice tone="error" className="mb-0! w-full">{error}</Notice>}
          {canWrite && <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu câu hỏi…" : "Lưu các câu hỏi"}</Button>}
          <Button onClick={() => onOpenChange(null)}>Đóng</Button>
          {canWrite && <Button variant="danger" icon="trash" className="ml-auto" disabled={busy} aria-label={`Xóa câu hỏi số ${openIndex + 1}`} onClick={() => onDelete(current.id)}>Xóa câu hỏi</Button>}
        </div>
      </form>}
    </Drawer>
  </div>;
}

/** Thanh lưu dính đáy, chỉ hiện khi có thay đổi: danh sách dài vẫn thấy nút Lưu. Đóng hay tải lại trang lúc này thì trình duyệt hỏi lại. */
export function SaveBar({ busy, onSave }: { busy: boolean; onSave: () => void }) {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  return <ActionBar label="Có thay đổi chưa lưu"><Button loading={busy} onClick={onSave}>{busy ? "Đang lưu câu hỏi…" : "Lưu các câu hỏi"}</Button></ActionBar>;
}

export type Confirmation = { title: string; note?: ReactNode; action: string; run: () => void | Promise<void> };

/** Hỏi lại trước khi xóa hoặc bỏ thay đổi. Chạy xong (kể cả lỗi) thì đóng, lỗi hiện ở màn bên dưới. */
export function ConfirmModal({ title, note, action, run, onClose }: Confirmation & { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    await run();
    onClose();
  }
  return <Modal title={title} busy={busy} onClose={onClose} footer={<>
    <Button data-autofocus="" disabled={busy} onClick={onClose}>Hủy</Button>
    <Button variant="danger-solid" loading={busy} onClick={() => void confirm()}>{action}</Button>
  </>}>{note && <p className="break-words text-muted line-clamp-4">{note}</p>}</Modal>;
}
