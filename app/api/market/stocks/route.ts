import { hasDashboardAccess } from '@/lib/balta-access';
import { stockDirectory } from '@/lib/kis-directory';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  if (!(await hasDashboardAccess(request))) return Response.json({ ok: false, error: '로그인이 필요합니다.' }, { status: 401 });
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 60).toLocaleLowerCase();
  const market = new URL(request.url).searchParams.get('market') || 'all';
  if (!q) return Response.json({ ok: true, rows: [] });
  try {
    const normalize=(v:string)=>v.toLocaleLowerCase().replace(/[\s.·_-]+/g,'');
    const key=normalize(q);
    if(!key)return Response.json({ok:true,rows:[]});
    const score=(s:{name:string,code:string})=>s.code===key||normalize(s.name)===key?0:s.code.startsWith(key)||normalize(s.name).startsWith(key)?1:2;
    const rows = (await stockDirectory()).filter(r => (market === 'all' || r.market === market) && (normalize(r.name).includes(key) || r.code.includes(key))).sort((a, b) => score(a)-score(b)).slice(0, 30);
    return Response.json({ ok: true, rows, asOf: new Date().toISOString() }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return Response.json({ ok: false, rows: [], error: '종목 검색을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 503 }); }
}
