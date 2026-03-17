import type { Metadata } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { Providers } from "@/components/providers";
import { HackathonBanner } from "@/components/hackathon-banner";
import { MobileBlock } from "@/components/mobile-block";
import { Toaster } from "sonner";
import "./globals.css";

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Rover",
  description: "AI-powered savings co-pilot for YO Protocol",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${jetbrainsMono.variable} ${spaceGrotesk.variable} font-mono antialiased`}>
        <HackathonBanner />
        <MobileBlock />
        <Providers>{children}</Providers>
        <Toaster 
          position="bottom-right" 
          theme="dark" 
          toastOptions={{
            classNames: {
              toast: 'bg-neutral-900 border border-white/10 text-white',
              success: 'bg-green-500/10 border-green-500/20 text-green-400',
              error: 'bg-red-500/10 border-red-500/20 text-red-400',
              loading: 'bg-blue-500/10 border-blue-500/20 text-blue-400',
            },
          }}
        />
      </body>
    </html>
  );
}
