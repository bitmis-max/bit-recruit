import type { ComponentProps } from "react";
import type { FormQuestion } from "../../lib/recruitment/types";
import { formatInterviewTime } from "../../lib/recruitment/interview-time";
import type { PublicSession } from "../../lib/recruitment/pipeline";
import { OTHER_OPTION } from "../admin/recruitment/otherOption";
import { Icon } from "../admin/ui/Icon";
import { isSessionQuestion, type AnswerValue } from "./questions";

type FieldKey = NonNullable<FormQuestion["field_key"]>;
// Bàn phím và gợi ý tự điền của điện thoại cho từng ô liên hệ.
const contactInput: Record<FieldKey, ComponentProps<"input">> = {
  full_name: { type: "text", autoComplete: "name", autoCapitalize: "words" },
  email: { type: "email", inputMode: "email", autoComplete: "email", autoCapitalize: "none", spellCheck: false },
  phone: { type: "tel", inputMode: "tel", autoComplete: "tel" },
  student_code: { type: "text", autoComplete: "off", autoCapitalize: "characters", spellCheck: false },
  class_name: { type: "text", autoComplete: "off", autoCapitalize: "characters", spellCheck: false },
  facebook_url: { type: "url", inputMode: "url", autoComplete: "off", autoCapitalize: "none", spellCheck: false, placeholder: "https://facebook.com/ten-cua-ban" },
};
const wideFields: (string | null)[] = ["full_name", "email", null];

/** "09:00 giờ Thứ Ba ngày 05/01/2027" → giờ và ngày, để gom ca theo ngày. */
function splitTime(value: string) {
  const [time, day] = formatInterviewTime(value).split(" giờ ");
  return { time, day };
}

function groupByDay(sessions: PublicSession[]) {
  const days = new Map<string, PublicSession[]>();
  for (const session of sessions) {
    const { day } = splitTime(session.start_time);
    days.set(day, [...(days.get(day) ?? []), session]);
  }
  return [...days];
}

type Props = {
  question: FormQuestion;
  sessions: PublicSession[];
  value: AnswerValue;
  other: string;
  error?: string;
  enterKeyHint: "next" | "send";
  onChange: (value: AnswerValue) => void;
  onOtherChange: (value: string) => void;
};

export function QuestionField({ question, sessions, value, other, error, enterKeyHint, onChange, onOtherChange }: Props) {
  const id = `q-${question.id}`;
  const errorId = `error-${question.id}`;
  const label = <>{question.question_text}{question.is_required && <span className="ml-1 text-danger">*</span>}</>;
  const errorLine = <p id={errorId} className="site-error"><span>{error}</span></p>;
  const wrapper = { "data-question": question.id, "data-invalid": error ? "" : undefined, "data-wide": wideFields.includes(question.field_key) || undefined };
  const isSession = isSessionQuestion(question);

  if (isSession || (!question.field_key && (question.question_type === "single_choice" || question.question_type === "multi_choice"))) {
    const multiple = !isSession && question.question_type === "multi_choice";
    const selected = Array.isArray(value) ? value : [value];
    const toggle = (option: string, checked: boolean) => onChange(!multiple ? option : checked ? [...selected, option] : selected.filter((item) => item !== option));
    return <fieldset {...wrapper} className="site-field" aria-describedby={error ? errorId : undefined}>
      <legend>{label}</legend>
      {isSession
        ? groupByDay(sessions).map(([day, items]) => <div key={day} role="group" aria-label={day} className="apply-day">
          <p>{day}</p>
          <div className="apply-sessions">{items.map((session) => {
            const end = splitTime(session.end_time);
            return <label key={session.id} className="apply-session">
              <input type="radio" name={id} value={session.id} required={question.is_required} checked={value === session.id} onChange={() => onChange(session.id)} />
              <b>{splitTime(session.start_time).time} – {end.day === day ? end.time : formatInterviewTime(session.end_time)}</b>
              {session.location && <span>{session.location}</span>}
              <Icon name="check" size={22} strokeWidth={3} />
            </label>;
          })}</div>
        </div>)
        : <div className="apply-options">{(question.options ?? []).map((option) => <div key={option}>
          <label className="apply-option">
            <input type={multiple ? "checkbox" : "radio"} name={id} value={option} checked={selected.includes(option)} onChange={(event) => toggle(option, event.target.checked)} />
            <span>{option === OTHER_OPTION ? "Mục khác:" : option}</span>
          </label>
          {option === OTHER_OPTION && selected.includes(OTHER_OPTION) && <input type="text" aria-label="Câu trả lời khác" placeholder="Nhập câu trả lời của bạn" value={other} enterKeyHint={enterKeyHint} aria-invalid={!!error} onChange={(event) => onOtherChange(event.target.value)} className="site-input" />}
        </div>)}</div>}
      {errorLine}
    </fieldset>;
  }

  const shared = {
    id, className: "site-input", required: question.is_required, value: String(value),
    "aria-invalid": !!error, "aria-describedby": error ? errorId : undefined,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  const typeProps: ComponentProps<"input"> = question.field_key ? contactInput[question.field_key]
    : question.question_type === "number" ? { type: "number", inputMode: "decimal", step: "any" }
    : { type: question.question_type === "date" ? "date" : "text" };
  return <div {...wrapper} className="site-field">
    <label htmlFor={id}>{label}</label>
    {!question.field_key && question.question_type === "long_text" ? <textarea rows={4} {...shared} /> : <input enterKeyHint={enterKeyHint} {...typeProps} {...shared} />}
    {errorLine}
  </div>;
}
