import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MISHWAR | لوحة الإدارة",
  description: "لوحة إدارة منصة مشوار",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
