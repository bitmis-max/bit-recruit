"use client";

import "./login.css";

export function SetupGuide() {
  return (
    <section className="login-setup">
      <h2 className="site-h2">Cấu hình Supabase & Google OAuth</h2>
      <p className="site-lead mt-4">Thiết lập các biến môi trường để đăng nhập và gửi mail cá nhân.</p>
      <p className="mt-6">Ứng dụng yêu cầu cấu hình Supabase để đăng nhập bằng tài khoản Google của bạn. Hãy làm theo các bước sau:</p>

      <ol>
        <li>
          <strong>Tạo dự án Supabase:</strong> Truy cập{" "}
          <a href="https://supabase.com" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
            supabase.com
          </a>{" "}
          và tạo một project mới.
        </li>
        <li>
          <strong>Cấu hình Google Auth:</strong>
          <ul>
            <li>Truy cập Google Cloud Console, tạo dự án và tạo <strong>OAuth Client ID</strong> (Web application).</li>
            <li>Trong Supabase Console, vào <strong>Authentication &gt; Providers &gt; Google</strong>. Copy địa chỉ <i>Redirect URL</i> và dán vào <strong>Authorized redirect URIs</strong> của Google Cloud Credentials.</li>
            <li>Nhập <strong>Client ID</strong> và <strong>Client Secret</strong> từ Google Cloud vào Supabase và kích hoạt Google provider.</li>
          </ul>
        </li>
        <li>
          <strong>Cập nhật file cấu hình:</strong> Mở file <code>.env.local</code> ở thư mục gốc của dự án và điền thông tin:
          <pre>
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key`}
          </pre>
        </li>
        <li>
          <strong>Production URL configuration:</strong> In <strong>Authentication &gt; URL Configuration</strong>, set <strong>Site URL</strong> to your deployed domain (for example, <code>https://your-domain.com</code>) and add <code>https://your-domain.com/auth/callback</code> to <strong>Redirect URLs</strong>. The app builds the callback URL from the domain currently in use.
        </li>
      </ol>

      <a href="https://supabase.com" target="_blank" rel="noopener noreferrer" className="site-btn site-btn-primary">Tạo dự án Supabase</a>
    </section>
  );
}
