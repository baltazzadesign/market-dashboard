'use client';
import { useState } from 'react';
import { buildChartPNG, downloadChartPNG, type ChartImageReport } from '../dashboard/chart-image';
import { Icon } from '../dashboard/Icon';
export function Export({ report, file }: { report: ChartImageReport; file: string }) {
  const [busy, set] = useState(false),
    [error, fail] = useState('');
  async function save(pdf: boolean) {
    if (busy) return;
    set(true);
    fail('');
    try {
      await document.fonts.ready;
      const blob = await buildChartPNG(report, new AbortController().signal, pdf);
      downloadChartPNG(blob, 'baltatool-' + file + (pdf ? '.pdf' : '.png'));
    } catch {
      fail('저장하지 못했어요. 잠시 후 다시 시도하세요.');
    } finally {
      set(false);
    }
  }
  return (
    <div className="ds-options br-export">
      {['PNG', 'PDF'].map((k, i) => (
        <button
          key={k}
          disabled={busy}
          onClick={() => void save(!!i)}
          aria-label={report.title + ' ' + k + ' 저장'}
        >
          <Icon name="download" size={14} />
          {k}
        </button>
      ))}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
