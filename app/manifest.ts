import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '발타툴 · 시장 대시보드',
    short_name: '발타툴',
    lang: 'ko',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#090a0c',
    theme_color: '#090a0c',
    icons: [192, 512].map((n) => ({
      src: '/assets/crown-' + n + '.png',
      sizes: n + 'x' + n,
      type: 'image/png',
    })),
    shortcuts: [
      {name:'한눈에 보기',url:'/glance'},
      { name: '매매일지', url: '/journal' },
      { name:'시장 관제',url:'/monitor' },
      { name: '수급', url: '/flow' },
      { name: '알림센터', url: '/alerts' },
    ],
  };
}
