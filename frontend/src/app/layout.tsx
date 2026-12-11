import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NexOps AI — IT Operations & Incident Management",
  description:
    "AI-Powered IT Operations and Incident Management System. Initial engineering foundation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 font-sans text-slate-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
      </body>
    </html>
  );
}
