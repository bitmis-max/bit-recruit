"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../hooks/useAuth";
import { safeNextPath } from "../../lib/auth/safe-next";
import { LoginGate } from "../../components/auth/LoginGate";
import { SetupGuide } from "../../components/auth/SetupGuide";
import { CubeMark } from "../../components/site/CubeMark";
import { PageTransition } from "../../components/site/PageTransition";

export default function LoginPage() {
  const { session, loading, supabaseConfigured, handleLogin, lastError, setLastError } = useAuth();
  const router = useRouter();

  useEffect(() => {
    const error = new URLSearchParams(window.location.search).get("error");
    if (error === "no_account") {
      setLastError("Gmail này chưa được CLB cấp tài khoản. Hãy chọn đúng Gmail bạn đã đăng ký với CLB, hoặc liên hệ Ban chủ nhiệm.");
    } else if (error === "oauth") {
      setLastError("Đăng nhập Google chưa thành công. Vui lòng thử lại.");
    }
  }, [setLastError]);

  useEffect(() => {
    if (!loading && session) {
      // Clear URL parameters to hide sensitive tokens
      const destination = safeNextPath(new URLSearchParams(window.location.search).get("next"));
      window.history.replaceState({}, document.title, destination);
      router.replace(destination);
    }
  }, [session, loading, router]);

  if (!supabaseConfigured) {
    return <PageTransition><main data-chapter="blue"><SetupGuide /></main></PageTransition>;
  }

  // Đã đăng nhập thì giữ màn chờ tới khi sang trang khác, không chớp lại form.
  return <PageTransition>
    {loading || session
      ? <main role="status" data-chapter="blue" className="site-loading login-waiting"><CubeMark /><p>Đang tải...</p></main>
      : <LoginGate onLogin={handleLogin} lastError={lastError} />}
  </PageTransition>;
}
