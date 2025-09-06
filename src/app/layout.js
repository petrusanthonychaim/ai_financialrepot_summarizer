import './globals.css';

export const metadata = { title: 'Financial Report Summarizer' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
