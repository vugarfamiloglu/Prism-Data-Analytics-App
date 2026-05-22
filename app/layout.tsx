import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Prism Data Analytics App',
  description:
    'Prism Data Analytics App pairs a Monaco-powered code editor with a no-code dashboard and PowerBI-class interactive charts. Upload data, write SQL or a Python-like DSL, chart results, ask AI for help.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-ink-900 text-chalk-100">{children}</body>
    </html>
  );
}
