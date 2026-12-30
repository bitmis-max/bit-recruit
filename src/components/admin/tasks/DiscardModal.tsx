"use client";

import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

/** Hỏi trước khi đóng ngăn kéo còn nội dung chưa lưu. */
export function DiscardModal({ onStay, onDiscard }: { onStay: () => void; onDiscard: () => void }) {
  return <Modal title="Bỏ nội dung đang nhập?" onClose={onStay} footer={<><Button data-autofocus="" onClick={onStay}>Quay lại</Button><Button variant="danger-solid" onClick={onDiscard}>Bỏ nội dung đang nhập</Button></>}>
    <p>Bạn đang sửa dở và chưa lưu.</p>
  </Modal>;
}
