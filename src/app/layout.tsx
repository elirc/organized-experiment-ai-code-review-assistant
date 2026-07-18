import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Code Review Assistant",
  description: "Streaming AI code reviews with inline severity annotations."
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main className="page">
          <header style={{ marginBottom: "1rem" }}>
            <h1 style={{ marginBottom: 0, letterSpacing: "0.02em" }}>AI-Powered Code Review Assistant</h1>
            <p className="small">Paste code/diffs, stream structured findings, and inspect inline review comments by severity.</p>
          </header>
          {children}
        </main>
      </body>
    </html>
  );
}
