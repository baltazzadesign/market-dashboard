import { hasDashboardAccess } from '@/lib/balta-access';
import {rankingFeed} from '@/lib/ranking-feed';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!(await hasDashboardAccess(request))) return Response.json({ ok: false, error: '로그인이 필요합니다.' }, { status: 401 });
  const url = new URL(request.url), sort = url.searchParams.get('sort') || 'up';
  if (!['up', 'down', 'turnover', 'volume'].includes(sort)) return Response.json({ ok: false, error: '정렬 기준을 확인해 주세요.' }, { status: 400 });
  const market = url.searchParams.get('market') || 'all';
  if (!['all', 'kospi', 'kosdaq'].includes(market)) return Response.json({ ok: false, error: '시장을 확인해 주세요.' }, { status: 400 });
  const code = market === 'kospi' ? '0001' : market === 'kosdaq' ? '1001' : '0000';
  try {
    const {asOf,rows}=await rankingFeed(code,sort);
    return Response.json({ ok: true, asOf, rows }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return Response.json({ ok: false, rows: [], error: '종목 순위를 불러오지 못했습니다. 다시 조회해 주세요.' }, { status: 503 }); }
}
