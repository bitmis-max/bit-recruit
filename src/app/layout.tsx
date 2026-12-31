import type { Metadata } from "next";
import { Be_Vietnam_Pro, Phudu } from "next/font/google";
import "./globals.css";
import { PublicNavbar } from "../components/navigation/PublicNavbar";
import { PublicFooter } from "../components/navigation/PublicFooter";
import { getClubContact } from "../lib/club-contact";

const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-be-vietnam-pro",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

// Phông tiêu đề (chữ thường cũng ra dạng chữ hoa).
const phudu = Phudu({
  variable: "--font-phudu",
  subsets: ["vietnamese", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tuyển thành viên CLB BIT",
  description: "Cổng thông tin tuyển thành viên Câu lạc bộ BIT",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${phudu.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <PublicNavbar />
        {children}
        <PublicFooter contact={await getClubContact()} />
      </body>
    </html>
  );
}
