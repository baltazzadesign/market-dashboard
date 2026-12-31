import type { Metadata } from "next";
import {hasAgenda} from "@/lib/calendar-agenda";
import HistoryWorkspace from "@/components/dashboard/HistoryWorkspace";
import { kstParts } from "@/lib/balta-model";
export const metadata:Metadata={title:"시장 캘린더 · 월간 평가"};
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string }> }) {
  const { tab, month } = await searchParams;
  const initialAgenda = tab === "agenda";
  const initialMonth = initialAgenda && typeof month === "string" && /^202[67]-(0[1-9]|1[0-2])$/.test(month) && hasAgenda(month) ? month : undefined;
  return <HistoryWorkspace initialAgenda={initialAgenda} initialMonth={initialMonth} initialDate={kstParts().date} initialTab={tab === 'review' || tab === 'positions' ? tab : 'calendar'}/>;
}
