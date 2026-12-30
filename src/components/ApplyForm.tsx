"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { draftKey, keepKnown, readDraft } from "../lib/recruitment/apply-draft";
import { formatInterviewRange } from "../lib/recruitment/interview-time";
import type { PublicSession } from "../lib/recruitment/pipeline";
import type { FormQuestion } from "../lib/recruitment/types";
import { getSupabaseClient } from "../lib/supabase/client";
import { friendlyError } from "../lib/ui/friendly-error";
import { Icon } from "./admin/ui/Icon";
import { ApplyAside } from "./apply/ApplyAside";
import { QuestionField } from "./apply/QuestionField";
import { activeQuestionsOf, answerOf, buildSchema, isSessionQuestion, missesOther, restoreAnswer, stepsOf, toRpcAnswer, type Answers, type AnswerValue, type OtherAnswers } from "./apply/questions";
import { SiteLink } from "./site/SiteLink";

type Props = { position: { id: string; name: string; description?: string | null }; questions: FormQuestion[]; interviewSessions: PublicSession[] };
type SaveState = "" | "saving" | "saved";

// Trình duyệt có thể chặn localStorage: khi đó không có nháp, vẫn điền và nộp đơn bình thường.
function loadDraft(key: string) {
  try {
    const raw = localStorage.getItem(key);
    const draft = readDraft(raw, Date.now());
    if (raw && !draft) localStorage.removeItem(key);
    return draft;
  } catch { return null; }
}
function clearDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* không lưu được thì cũng không có gì để xóa */ }
}

export default function ApplyForm({ position, questions, interviewSessions }: Props) {
  const activeQuestions = activeQuestionsOf(questions, interviewSessions);
  const steps = stepsOf(activeQuestions);
  const [answers, setAnswers] = useState<Answers>({});
  const [otherAnswers, setOtherAnswers] = useState<OtherAnswers>({});
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<"next" | "back">();
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("");
  const unsaved = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const router = useRouter();

  // Ca vừa hết chỗ thì bước chọn ca có thể biến mất: không để đứng ở bước không còn.
  const current = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const step = steps[current];
  const isLast = current >= steps.length - 1;
  const key = draftKey(position.id);

  // Điền lại đơn đang dở. Đọc sau khi trang hiện ra, để HTML của máy chủ và trình duyệt giống nhau.
  useEffect(() => {
    const draft = loadDraft(key);
    if (!draft) return;
    const saved = keepKnown(draft.values, activeQuestions.map((question) => question.id));
    const restored = activeQuestions.flatMap((question) => {
      const value = restoreAnswer(question, saved[question.id], interviewSessions);
      return value ? [{ id: question.id, ...value }] : [];
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnswers(Object.fromEntries(restored.map(({ id, answer }) => [id, answer])));
    setOtherAnswers(Object.fromEntries(restored.map(({ id, other }) => [id, other])));
    setSaveState("saved");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ đọc một lần khi mở trang
  }, [key]);

  function saveDraft() {
    if (!unsaved.current) return;
    unsaved.current = false;
    try {
      const values = Object.fromEntries(activeQuestions.map((question) => [question.id, { answer: answerOf(question, answers), other: otherAnswers[question.id] }]));
      localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), values }));
      setSaveState("saved");
    } catch { setSaveState(""); }
  }
  useEffect(() => {
    const timer = window.setTimeout(saveDraft, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hẹn giờ lại sau mỗi lần điền
  }, [answers, otherAnswers]);

  function markChanged(id: string) {
    unsaved.current = true;
    setSaveState("saving");
    setFieldErrors((errors) => ({ ...errors, [id]: "" }));
  }
  const updateAnswer = (id: string, value: AnswerValue) => {
    setAnswers((values) => ({ ...values, [id]: value }));
    markChanged(id);
  };

  function goTo(index: number) {
    flushSync(() => {
      setDirection(index > current ? "next" : "back");
      setStepIndex(index);
      setSubmitError(null);
    });
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }

  // Đơn dài: đưa người nộp tới câu lỗi đầu tiên (kể cả ở bước trước), không để họ tự cuộn tìm.
  function showErrors(errors: Record<string, string>) {
    const index = steps.findIndex((item) => item.questions.some((question) => errors[question.id]));
    const first = steps[index]?.questions.find((question) => errors[question.id]);
    flushSync(() => {
      setFieldErrors((all) => ({ ...all, ...errors }));
      if (index >= 0 && index !== current) { setDirection("back"); setStepIndex(index); }
    });
    const block = first && formRef.current?.querySelector<HTMLElement>(`[data-question="${first.id}"]`);
    block?.scrollIntoView({ block: "center" });
    (block?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? block?.querySelector<HTMLElement>("input,textarea"))?.focus({ preventScroll: true });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setSubmitError(null);

    const result = buildSchema(activeQuestions, interviewSessions)
      .safeParse({ answers: Object.fromEntries(activeQuestions.map((question) => [question.id, answerOf(question, answers)])) });
    const errors: Record<string, string> = {};
    for (const issue of result.error?.issues ?? []) errors[String(issue.path[1] ?? issue.path[0])] ??= issue.message;
    for (const question of activeQuestions) if (missesOther(question, answers, otherAnswers)) errors[question.id] ??= "Vui lòng nhập câu trả lời cho mục khác";

    // Chưa tới bước cuối thì chỉ xét câu của bước đang mở.
    if (!isLast) {
      const own = Object.fromEntries(step.questions.filter((question) => errors[question.id]).map((question) => [question.id, errors[question.id]]));
      if (Object.keys(own).length) showErrors(own); else goTo(current + 1);
      return;
    }
    if (!result.success || Object.keys(errors).length) { showErrors(errors); return; }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setSubmitError("Chưa cấu hình kết nối Supabase. Vui lòng báo ban quản trị.");
      return;
    }

    setLoading(true);
    const values = result.data.answers;
    const { data, error } = await supabase.rpc("submit_application", {
      p_position_id: position.id,
      p_answers: activeQuestions.map((question) => toRpcAnswer(question, values[question.id], otherAnswers, interviewSessions)),
    });
    setLoading(false);

    const sessionQuestion = activeQuestions.find(isSessionQuestion);
    if (error && sessionQuestion && /^Ca phỏng vấn/.test(error.message)) {
      // Ca vừa đầy hoặc vừa qua: lấy lại danh sách ca, giữ nguyên phần đã điền.
      updateAnswer(sessionQuestion.id, "");
      setSubmitError(`${error.message} Phần bạn đã điền vẫn được giữ.`);
      showErrors({ [sessionQuestion.id]: error.message });
      router.refresh();
    } else if (error) {
      setSubmitError(error.code === "23505" || /duplicate key/i.test(error.message)
        ? "Địa chỉ email này đã nộp đơn cho vị trí này."
        : `Chưa gửi được đơn: ${friendlyError(error, "Có lỗi xảy ra. Vui lòng thử lại sau ít phút.")}`);
    } else if (typeof data !== "string" || !data) {
      setSubmitError("Máy chủ chưa trả về mã theo dõi. Vui lòng thử lại hoặc liên hệ ban quản trị.");
    } else {
      unsaved.current = false;
      clearDraft(key);
      flushSync(() => setDone(true));
      window.scrollTo(0, 0);
      titleRef.current?.focus({ preventScroll: true });
    }
  }

  const chosenId = activeQuestions.filter(isSessionQuestion).map((question) => answers[question.id])[0];
  const chosen = interviewSessions.find((session) => session.id === chosenId);

  return <>
    <ApplyAside position={position} filled={done ? 3 : current} intro={current === 0} done={done}>
      {done
        ? <p className="apply-done"><Icon name="check" size={22} strokeWidth={3} />Đã nộp đơn</p>
        : steps.length > 0 && <ol className="apply-steps">{steps.map((item, index) => <li key={item.title} data-passed={index < current || undefined} aria-current={index === current ? "step" : undefined}>
          {index < current ? <button type="button" disabled={loading} onClick={() => goTo(index)}>{item.title}</button> : <span>{item.title}</span>}
        </li>)}</ol>}
    </ApplyAside>

    <div className="apply-main">
      {done ? <div role="status" className="apply-success">
        <Image src="/logo.png" alt="" width={260} height={260} loading="eager" />
        <h2 ref={titleRef} tabIndex={-1} className="site-h2">Cảm ơn bạn đã điền đơn đăng ký {position.name}</h2>
        {chosen && <p className="site-lead">Ca phỏng vấn của bạn: {formatInterviewRange(chosen.start_time, chosen.end_time)}{chosen.location ? `, ${chosen.location}` : ""}.</p>}
        <p className="site-lead">Ban tuyển sẽ liên hệ với bạn qua email hoặc số điện thoại trong đơn.</p>
        <div className="flex flex-wrap gap-3"><SiteLink href="/positions" className="site-btn">Quay lại các ban đang tuyển</SiteLink><SiteLink href="/" className="site-btn site-btn-outline">Về trang chủ</SiteLink></div>
      </div> : <form ref={formRef} onSubmit={handleSubmit} onBlur={saveDraft} noValidate>
        {step && <section key={step.title} className="apply-step" data-direction={direction}>
          <h2 ref={titleRef} tabIndex={-1} className="site-h2">{step.title}</h2>
          {step.questions.map((question) => <QuestionField key={question.id} question={question} sessions={interviewSessions}
            value={answerOf(question, answers)} other={otherAnswers[question.id] ?? ""} error={fieldErrors[question.id]} enterKeyHint={isLast ? "send" : "next"}
            onChange={(value) => updateAnswer(question.id, value)}
            onOtherChange={(value) => { setOtherAnswers((values) => ({ ...values, [question.id]: value })); markChanged(question.id); }} />)}
        </section>}
        {isLast && interviewSessions.length === 0 && questions.some(isSessionQuestion) && <p className="site-notice site-notice-warm mt-7">Hiện chưa có ca phỏng vấn để chọn. Ban tuyển sẽ liên hệ lịch với bạn sau.</p>}
        <div className="apply-bar">
          {submitError && <p role="alert" className="site-notice">{submitError}</p>}
          {current > 0 && <button type="button" disabled={loading} onClick={() => goTo(current - 1)} className="site-btn site-btn-outline">Quay lại</button>}
          <button type="submit" aria-disabled={loading} className="site-btn">
            {loading ? "Đang gửi đơn…" : isLast ? "Gửi đơn ứng tuyển" : "Tiếp tục"}
            {!isLast && <Icon name="arrow-right" size={22} strokeWidth={2.4} />}
          </button>
          {saveState && <span className="apply-saved">{saveState === "saving" ? "Đang lưu…" : "Đã lưu"}</span>}
        </div>
      </form>}
    </div>
  </>;
}
