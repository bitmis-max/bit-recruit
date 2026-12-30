"use client";

import { useState } from "react";
import { formatAnswer } from "../../../lib/recruitment/pipeline";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export type ApplicantAnswerDisplay = {
  question_text: string;
  answer_text: string | null;
  answer_json: unknown;
};

export function ApplicantAnswersModal({ applicantName, answers }: { applicantName: string; answers: ApplicantAnswerDisplay[] }) {
  const [open, setOpen] = useState(false);

  return <>
    <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>Xem câu trả lời</Button>
    {open && <Modal size="lg" closeOnBackdrop title="Câu trả lời ứng tuyển" note={applicantName} onClose={() => setOpen(false)}>
      {answers.length ? <ul className="divide-y divide-line">{answers.map((answer, index) => <li key={`${answer.question_text}-${index}`} className="py-3.5">
        <h3 className="break-words font-semibold">{answer.question_text || "Câu hỏi"}</h3>
        <p className="mt-1 whitespace-pre-wrap break-words">{formatAnswer(answer)}</p>
      </li>)}</ul> : <p className="py-5 text-muted">Chưa có câu trả lời cho đơn này.</p>}
    </Modal>}
  </>;
}
