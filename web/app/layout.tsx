import type { Metadata } from "next";
import { Sarabun } from "next/font/google";
import { SessionProvider } from "@/lib/client/session";
import { t } from "@/lib/client/copy";
import "./globals.css";

const sarabun = Sarabun({
  variable: "--font-sarabun",
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: t.brand.name, template: `%s · ${t.brand.name}` },
  description: t.brand.tagline,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={sarabun.variable}>
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
