import { z } from "zod";
import type { FormQuestion } from "../../lib/recruitment/types";
import { formatInterviewRange } from "../../lib/recruitment/interview-time";
import type { PublicSession } from "../../lib/recruitment/pipeline";
import { OTHER_OPTION } from "../admin/recruitment/otherOption";

export type AnswerValue = string | string[];
/** Câu trả lời và phần chữ tự nhập của lựa chọn "Khác", theo id câu hỏi. */
export type Answers = Record<string, AnswerValue>;
export type OtherAnswers = Record<string, string>;

const interviewAvailabilityQuestion = "Thời gian có thể tham gia phỏng vấn";
const normalizeQuestionText = (text: string) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
export const isSessionQuestion = (question: FormQuestion) => normalizeQuestionText(question.question_text) === normalizeQuestionText(interviewAvailabilityQuestion);

const isMultiChoice = (question: FormQuestion) => question.question_type === "multi_choice" && !question.field_key && !isSessionQuestion(question);
export const answerOf = (question: FormQuestion, answers: Answers): AnswerValue => answers[question.id] ?? (isMultiChoice(question) ? [] : "");

/** Câu hỏi đang dùng, đúng thứ tự gửi đi: câu chọn ca đứng cuối, và chỉ có khi còn ca để chọn. */
export function activeQuestionsOf(questions: FormQuestion[], sessions: PublicSession[]): FormQuestion[] {
  const availabilityIndex = questions.findIndex(isSessionQuestion);
  return questions
    .filter((question, index) => !isSessionQuestion(question) || (sessions.length > 0 && index === availabilityIndex))
    .sort((a, b) => Number(isSessionQuestion(a)) - Number(isSessionQuestion(b)) || a.order_index - b.order_index);
}

/** Ba bước của đơn. Bước không có câu hỏi thì bỏ. */
export function stepsOf(activeQuestions: FormQuestion[]) {
  return [
    { title: "Thông tin liên hệ", questions: activeQuestions.filter((question) => question.field_key && !isSessionQuestion(question)) },
    { title: "Câu hỏi", questions: activeQuestions.filter((question) => !question.field_key && !isSessionQuestion(question)) },
    { title: "Chọn ca phỏng vấn", questions: activeQuestions.filter(isSessionQuestion) },
  ].filter((step) => step.questions.length > 0);
}

export function buildSchema(activeQuestions: FormQuestion[], sessions: PublicSession[]) {
  const answerShape: Record<string, z.ZodType> = {};
  for (const question of activeQuestions) {
    const required = question.is_required;
    if (isSessionQuestion(question)) {
      answerShape[question.id] = z.string().min(1, "Vui lòng chọn ca phỏng vấn").refine((value) => sessions.some((session) => session.id === value), "Ca phỏng vấn không hợp lệ");
      continue;
    }
    if (question.field_key) {
      let fieldSchema = z.string();
      if (required) fieldSchema = fieldSchema.trim().min(1, `${question.question_text} là bắt buộc`);
      if (question.field_key === "email") fieldSchema = fieldSchema.refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Email không đúng định dạng");
      if (question.field_key === "facebook_url") fieldSchema = fieldSchema.refine((value) => !value.trim() || /^https:\/\/(www\.|m\.|web\.)?(facebook|fb)\.com\/.+/.test(value.trim()), "Link Facebook phải bắt đầu bằng https://facebook.com/ hoặc https://fb.com/");
      answerShape[question.id] = fieldSchema;
      continue;
    }
    switch (question.question_type) {
      case "number": {
        const numberSchema = z.number({ error: "Giá trị phải là một số hợp lệ" }).finite("Giá trị phải là một số hữu hạn");
        // `.optional()` phải nằm trong preprocess: để ngoài thì ô trống của câu không bắt buộc vẫn bị báo lỗi.
        answerShape[question.id] = z.preprocess(
          (value) => value === "" || value == null ? undefined : Number(value),
          required ? numberSchema : numberSchema.optional(),
        );
        break;
      }
      case "multi_choice": {
        const choiceSchema = z.array(z.string());
        answerShape[question.id] = required
          ? choiceSchema.min(1, "Vui lòng chọn ít nhất một phương án")
          : choiceSchema;
        break;
      }
      default: {
        let textSchema = z.string();
        if (required) textSchema = textSchema.trim().min(1, "Câu trả lời này là bắt buộc");
        if (question.question_type === "date") {
          textSchema = textSchema.refine((value) => {
            if (!value) return true;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const date = new Date(`${value}T00:00:00Z`);
            return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
          }, "Ngày không hợp lệ");
        }
        if (question.question_type === "single_choice" && question.options?.length) {
          textSchema = textSchema.refine((value) => !value || question.options!.includes(value), "Vui lòng chọn phương án hợp lệ");
        }
        answerShape[question.id] = textSchema;
      }
    }
  }
  return z.object({ answers: z.object(answerShape) });
}

/** Chọn "Khác" mà chưa nhập chữ. */
export function missesOther(question: FormQuestion, answers: Answers, others: OtherAnswers): boolean {
  if (!(question.options ?? []).includes(OTHER_OPTION)) return false;
  const value = answerOf(question, answers);
  const selected = Array.isArray(value) ? value.includes(OTHER_OPTION) : value === OTHER_OPTION;
  return selected && !others[question.id]?.trim();
}

/** Một câu trả lời đúng dạng RPC `submit_application` nhận. `value` là giá trị đã qua `buildSchema`. */
export function toRpcAnswer(question: FormQuestion, value: unknown, others: OtherAnswers, sessions: PublicSession[]) {
  if (isSessionQuestion(question)) {
    const selectedSession = sessions.find((session) => session.id === value);
    return { question_id: question.id, text: selectedSession ? formatInterviewRange(selectedSession.start_time, selectedSession.end_time) : null, json: selectedSession ? [selectedSession.id] : [] };
  }
  if (isMultiChoice(question)) {
    const selected = (value ?? []) as string[];
    const json = selected.map((item) => item === OTHER_OPTION ? (others[question.id] ?? "").trim() : item);
    return { question_id: question.id, text: null, json };
  }
  const text = value === OTHER_OPTION ? (others[question.id] ?? "").trim() : value == null || value === "" ? null : String(value);
  return { question_id: question.id, text, json: null };
}

/** Lấy lại một câu trả lời từ bản nháp. Lựa chọn không còn trong biểu mẫu, ca đã đầy hoặc đã qua thì bỏ. */
export function restoreAnswer(question: FormQuestion, saved: unknown, sessions: PublicSession[]): { answer: AnswerValue; other: string } | null {
  if (!saved || typeof saved !== "object") return null;
  const { answer, other } = saved as { answer?: unknown; other?: unknown };
  const otherText = typeof other === "string" ? other : "";
  const options = question.options ?? [];
  if (isMultiChoice(question)) return Array.isArray(answer) ? { answer: options.filter((option) => answer.includes(option)), other: otherText } : null;
  if (typeof answer !== "string") return null;
  if (isSessionQuestion(question)) return sessions.some((session) => session.id === answer) ? { answer, other: "" } : null;
  if (question.question_type === "single_choice" && !question.field_key && !options.includes(answer)) return null;
  return { answer, other: otherText };
}
