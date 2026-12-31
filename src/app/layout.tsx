import type { Metadata, Viewport } from "next";
import { WorkspaceProvider, AppShell } from "@/components/compass";
import "./globals.css";
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};
export const metadata: Metadata = {
  title: "Alumnx Compass — Find your direction",
  description:
    "Explore Alumnx programs, build your career profile and discover relevant jobs.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <WorkspaceProvider>
          <AppShell>{children}</AppShell>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
