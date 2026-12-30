import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    // Ảnh sự kiện và ảnh ban nằm trên Supabase Storage: cho phép thu nhỏ theo màn hình (xem components/site/StoredImage).
    remotePatterns: supabaseUrl ? [new URL("/storage/v1/object/public/**", supabaseUrl)] : [],
    // Chỉ khi chạy với Supabase trên máy: Next chặn địa chỉ nội bộ theo mặc định.
    dangerouslyAllowLocalIP: supabaseUrl?.startsWith("http://127.0.0.1") ?? false,
    // Giữ bản đã thu nhỏ 31 ngày: gói Vercel miễn phí có hạn mức số lần xử lý ảnh mỗi tháng. Ảnh mới luôn có tên mới.
    minimumCacheTTL: 2678400,
  },
  // Chống clickjacking (web khác nhúng trang vào iframe) và đoán sai loại nội dung.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
  experimental: {
    // Keep recently visited dynamic pages in the client router cache for quick tab switching.
    staleTimes: {
      dynamic: 300,
      static: 300,
    },
  },
};

export default nextConfig;
