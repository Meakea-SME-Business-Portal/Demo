import type { Metadata } from "next";
import { Playfair_Display, Raleway, Red_Hat_Mono } from "next/font/google";
import "./globals.css";

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-serif",
});

const raleway = Raleway({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

const redHatMono = Red_Hat_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Management System Demo",
  description:
    "Multi-tenant operations & client workspace powered by Supabase and MEAKEA SSO.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${playfair.variable} ${raleway.variable} ${redHatMono.variable}`}
    >
      <body className="min-h-screen bg-[#070709] text-[#f8fafc] antialiased">
        {children}
      </body>
    </html>
  );
}
