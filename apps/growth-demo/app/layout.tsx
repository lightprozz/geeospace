import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import './globals.css';
export const metadata: Metadata = { title: 'Gee-O Growth · Mỗi tiến bộ đều đáng ghi nhận', description: 'Không gian ghi nhận năng lực, bằng chứng học tập và thành tựu của Gee-O.', icons: { icon: '/icon.svg' } };
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) { return <html lang="vi"><body>{children}</body></html>; }
