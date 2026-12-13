import Link from 'next/link';
import { Icon, type IconName } from '@/components/dashboard/Icon';
const features: [IconName, string, string, string][] = [
  ['activity','시장 DNA','오늘과 비슷한 장의 다음 날·5거래일 뒤 흐름과 상대강도, 수급 축적 후보를 확인하세요.','/dna'],
  ['chart','멀티차트','2·4·6분할 화면에 지수와 종목을 놓고 추세선, 가격선, 메모를 저장하세요.','/charts'],
  ['clock','타임머신','선택한 분까지의 거래대금 순위와 업종 이동을 최대 60배속으로 재생합니다.','/replay'],
  ['grid','한눈에 보기','홈 화면에 추가할 요약 페이지입니다. 설정에서 한 손 모드와 단축키도 지정하세요.','/glance'],
  ['lab','전략 검증','장전 후보의 조건을 조합하고 AI 매매 신호 발생 뒤 5·15·30·60분 성과를 확인하세요.','/lab'],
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
    'chart',
    'AI 신호 성적표',
    '선정된 종목 중 시장과 수급 조건을 좁혀 성과와 종가 기준 낙폭을 비교하세요.',
    '/lab',
  ],
  ['layers', '종목 비교', '관심종목을 최대 4개 선택해 수급과 현금흐름을 나란히 비교하세요.', '/compare'],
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
export default function Updates() {
  return (
    <main className="ds ds-page">
      <div>
        <small>2026.12.13　/　BALTATOOL</small>
        <h1>업데이트 내역</h1>
      </div>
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
