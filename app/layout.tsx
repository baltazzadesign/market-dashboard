import { RecordRelease } from "@/components/suite/Releases";
import type { Metadata } from "next";
import "./globals.css";
import "./terminal.css";
import "./live-interface.css";
import "./premium.css";
import "./desk.css";
import "./observatory.css";
import "./atlas.css";
import "./workbench.css";
import "./suite.css";
import "./refinement.css";
import "./terminal-polish.css";
import PersonalProvider from "@/components/desk/Personal";
import LiveInterface from '@/components/dashboard/LiveInterface';
import { parseAdditionalHolidays } from '@/lib/market-calendar';
import {FlowMarketProvider} from '@/components/dashboard/FlowMarketContext';
import TerminalHeader from "@/components/dashboard/TerminalHeader";
export const metadata: Metadata = {
  title: { default: "baltatool · 시장 대시보드", template: "%s · baltatool" },
  description: "코스피·코스닥 시장 폭, 투자자 수급, 주요 신호와 일별 기록을 한 화면에서 확인하세요.",
  icons: { icon: [{ url: '/icon.svg?v=balta-crown-1', type: 'image/svg+xml' }, { url: '/favicon.ico?v=balta-crown-1', sizes: '16x16 32x32 48x48 64x64' }], apple: '/assets/crown-192.png' },
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko" data-scroll-behavior="smooth"><body><RecordRelease sha={process.env.VERCEL_GIT_COMMIT_SHA?.slice(0,8) ?? ""}/><div aria-hidden="true" className="br-launch"><img src="/assets/balta-logo-v2.webp" width="216" alt=""/></div><LiveInterface holidays={parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)}><FlowMarketProvider><PersonalProvider><TerminalHeader/>{children}</PersonalProvider></FlowMarketProvider></LiveInterface></body></html>;
}
