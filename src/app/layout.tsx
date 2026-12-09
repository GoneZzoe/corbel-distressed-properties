import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Corbel Distressed Properties",
  description: "An independent internship practice project for Corbel.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-CA">
      <body className="bg-stone-50 font-sans text-stone-900">{children}</body>
    </html>
  );
}
