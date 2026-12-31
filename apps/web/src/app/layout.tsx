import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Freelance — Find your next great collaboration", description: "A marketplace connecting independent professionals with clients." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
