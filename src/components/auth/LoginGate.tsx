"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "../admin/ui/Icon";
import { Cube } from "../site/Cube";
import { GoogleAuthButton } from "./GoogleAuthButton";
import "./login.css";

export function LoginGate({ onLogin, lastError }: { onLogin: (email: string, password: string) => Promise<void>; lastError: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Lỗi của cách đăng nhập nào hiện cạnh cách đó: chưa bấm nút email/mật khẩu thì là lỗi trả về từ Google.
  const [usedPassword, setUsedPassword] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSubmitting(true); setUsedPassword(true);
    try { await onLogin(email, password); } finally { setSubmitting(false); }
  }
  const error = lastError && <p role="alert" className="site-notice login-error">{lastError}</p>;

  return <main data-chapter="blue" className="login">
    <div className="login-art" aria-hidden="true">
      <Cube top={{ src: "/hero/2.png", position: "50% 80%" }} left={{ src: "/hero/5.jpg", position: "50% 50%" }} right={{ src: "/hero/3.jpg", position: "50% 60%" }} sizes="(max-width: 900px) 210px, 460px" />
    </div>
    <div className="login-panel">
      <h1 className="site-h2 site-rise"><span><span>Đăng nhập</span></span></h1>
      <p className="font-semibold">BIT · Quản trị CLB</p>
      <p>Bấm “Tiếp tục với Google” và chọn đúng Gmail đã đăng ký với CLB. Chưa vào được thì nhờ Ban chủ chốt kiểm tra email trong hồ sơ thành viên của bạn.</p>
      {!usedPassword && error}
      <GoogleAuthButton />
      <details className="login-password">
        <summary><span>hoặc</span><b>Email, Mật khẩu</b><Icon name="chevron-down" size={20} strokeWidth={2.4} /></summary>
        <form onSubmit={submit}>
          <div className="site-field"><label htmlFor="login-email">Email</label><input id="login-email" required type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} enterKeyHint="next" value={email} onChange={(e) => setEmail(e.target.value)} className="site-input" /></div>
          <div className="site-field"><label htmlFor="login-password">Mật khẩu</label><input id="login-password" required type="password" autoComplete="current-password" enterKeyHint="go" value={password} onChange={(e) => setPassword(e.target.value)} className="site-input" /></div>
          {usedPassword && error}
          <button type="submit" disabled={submitting} className="site-btn site-btn-outline">{submitting ? "Đang đăng nhập…" : "Đăng nhập"}</button>
        </form>
      </details>
    </div>
  </main>;
}
