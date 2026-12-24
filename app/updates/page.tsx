import { Releases } from '@/components/suite/Releases';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/dashboard/Icon';
const features: [IconName, string, string, string][] = [
  ['chart','순위에서 종목 수급까지','순위에서 보던 투자자를 수급 상세에 그대로 표시합니다. 차트 기간·단위·배치는 이 기기에 기억합니다.','/investor-ranking'],
  ['activity','AI 매매 판단 근거','조건별 확인 결과를 보고, 후보 기준가와 시각을 일지 초안으로 가져올 수 있습니다.','/ai-trading'],
  ['calendar','캘린더 간략 표시','간략 표시로 지수 등락률과 Pulse를 모아 보고, 상세 표시로 수급과 시장폭을 확인하세요.','/history'],
  ['activity','시장 위험도 · 동기화 차트','시장 위험도와 당일 유사 구간 해설, 선물 비교, 업종 재생, 블랙박스를 한곳에서 봅니다.','/command'],
  ['chart','종목 종합 분석','수급·재무·공매도·대차잔고와 주체별 추정 단가를 확인하세요.','/equity'],
  ['calendar','경제 이벤트','2027년 금리 회의와 CPI, 만기 예상일, 내가 등록한 실적 일정을 모아 봅니다.','/events'],
  ['search','조건검색 확장','가격·거래량을 수급과 함께 저장하면 두 거래일의 결합 조건을 비교합니다. 미확인 종목은 알림에서 제외됩니다.','/smart-money'],
  ['lab','5개 전략 자동 비교','같은 필터의 전략별 성과와 기간별 결과, 손실 패턴을 비교합니다.','/lab'],
  ['activity','시장 DNA','대형·중형·소형주 등락을 비교하고, 같은 장세 이후 양 지수의 1~5거래일 수익률과 종목별 수급 근거를 확인하세요.','/dna'],
  ['settings','대시보드 직접 배치','대시보드 편집에서 화면 배치를 열고, 이동 손잡이와 너비 조절로 카드를 정리하세요.','/'],
  ['chart','멀티차트','종목명으로 검색하고 2·4·6분할 구성을 장전·장중·장마감별로 저장하세요.','/charts'],
  ['clock','타임머신','시각을 직접 입력하고 내 AI 매매 신호와 시장 변화를 실제 시간 또는 압축 시간으로 재생하세요.','/replay'],
  ['grid','한눈에 보기','홈 화면에 추가할 요약 페이지입니다. 설정에서 한 손 모드와 단축키도 지정하세요.','/glance'],
  ['lab','전략 검증','손실률을 조건별로 비교하고 AI 매매 신호의 5·15·30·60분 성과에서 당시 시장으로 이동하세요.','/lab'],
  ['book','나의 매매 습관','매매일지에서 손익비와 낙폭, 진입·청산 습관을 점검하세요.','/journal'],
  ['layers','시장 지도 · 스마트머니','거래대금 면적, 주도주 변화, 업종 간 거래 비중과 연속 순매수를 살펴보세요.','/atlas'],
  ['book','BALTA DAILY','장 마감 결산을 세로 이미지로 저장하세요.','/close'],
  ['chart','모의매매 · 블라인드 복기','장전 후보의 가상 계좌를 추적하거나 일봉을 하루씩 열며 연습하세요.','/practice'],
  [
    'activity',
    '시장 관제',
    '시장을 움직인 시각을 눌러 당시 수급과 지수를 복기하세요. 거래대금과 체결강도가 급증한 종목도 함께 볼 수 있습니다.',
    '/monitor',
  ],
  [
    'book',
    '매매일지',
    '청산 거래가 있는 달에는 반복한 실수와 유사 거래를 분석하고 월간 리포트를 저장할 수 있습니다.',
    '/journal',
  ],
  [
    'settings',
    '내 화면',
    '상단 계정 메뉴에서 색상과 시즌 장식을 고르세요. 대시보드에서 차트 기간과 관심종목 폴더를 저장할 수 있습니다.',
    '/',
  ],
  [
    'bell',
    '푸시 진단',
    '알림센터에서 기기를 등록한 뒤 테스트를 보내 보세요. 장중 알림은 별도로 켜야 합니다.',
    '/alerts',
  ],
];
const release=process.env.VERCEL_GIT_COMMIT_SHA?.slice(0,8);
export default function Updates() {
  return (
    <main className="ds ds-page">
      <div>
        <small>BALTATOOL　/　{release?'배포 '+release:'개발 버전'}</small>
        <h1>업데이트 내역</h1>
      </div>
      <Releases />
      <div className="ds-grid">
        {features.map(([icon, title, detail, url]) => (
          <Link className="ds-card ds-stack br-feature" href={url} key={title}>
            <Icon name={icon} size={24} />
            <h2>{title} ↗</h2>
            <p>{detail}</p>
          </Link>
        ))}
      </div>
      <div className="ds-card ds-stack">
        <h2>이전 업데이트</h2>
        <p>대시보드 배치 6종, 독립 차트, 통합 검색과 시장 복기 북마크를 추가했습니다.</p>
        <Link href="/replay">시장 복기 열기 ↗</Link>
      </div>
    </main>
  );
}
