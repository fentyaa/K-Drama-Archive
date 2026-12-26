import "./globals.css";
export const metadata = { title: "K-Drama Archive" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (<html lang="id"><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Space+Grotesk:wght@500;700&display=swap" /></head><body>{children}</body></html>);
}
