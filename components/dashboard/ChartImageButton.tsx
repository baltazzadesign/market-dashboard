'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { buildChartPNG, downloadChartPNG, type ChartImageReport } from './chart-image';
import s from './ChartImageButton.module.css';

export type ChartImageJob = {
  content: ReactNode;
  plots: number;
  filename: string;
  report: (root: HTMLDivElement) => ChartImageReport;
};
type ScreenImageJob = {
  filename: string;
  capture: (signal: AbortSignal) => Promise<Blob>;
};
export default function ChartImageButton({
  createJob,
  pngOnly = false,
  disabled,
  label = '차트 이미지 저장',
  title,
}: {
  createJob: (pdf: boolean) => ChartImageJob | ScreenImageJob;
  pngOnly?: boolean;
  disabled?: boolean;
  label?: string;
  title: string;
}) {
  const [job, setJob] = useState<ChartImageJob | ScreenImageJob | null>(null),
    [message, setMessage] = useState(''),
    [failed, setFailed] = useState(false);
  const [show, open] = useState(false),
    pdf = useRef(false);
  function start(format: boolean) {
    if (lock.current) return;
    lock.current = true;
    pdf.current = format;
    open(false);
    setFailed(false);
    setMessage('');
    try {
      setJob(createJob(format));
    } catch {
      lock.current = false;
      setFailed(true);
      setMessage('저장할 자료를 준비하지 못했습니다. 다시 시도하세요.');
    }
  }
  const stage = useRef<HTMLDivElement>(null),
    lock = useRef(false);
  useEffect(() => {
    if (!job) return;
    const abort = new AbortController();
    async function render(current: ChartImageJob | ScreenImageJob) {
      if ('capture' in current) return current.capture(abort.signal);
      const start = performance.now();
      let ready = 0;
      while (ready < 3) {
        await new Promise((resolve) => setTimeout(resolve, 80));
        abort.signal.throwIfAborted();
        const plots = stage.current?.querySelectorAll<SVGSVGElement>(
          'svg.recharts-surface, svg[data-stock-flow-chart], svg[data-stock-cash-chart], svg[data-investor-ranking-chart], svg[data-reversal-image-chart], svg[data-flow-watch-image-chart], svg[data-market-calendar-image-chart]',
        );
        ready =
          plots?.length === current.plots &&
          Array.from(plots).every((svg) => svg.getBoundingClientRect().width > 200)
            ? ready + 1
            : 0;
        if (performance.now() - start > 10000)
          throw new Error('차트 준비가 지연되었습니다. 잠시 후 다시 저장해 주세요.');
      }
      if (!stage.current) throw new Error('차트 저장을 다시 시도해 주세요.');
      // The job captures rows/options at click time; refreshes cannot mix snapshots.
      const report = current.report(stage.current);
      return buildChartPNG(report, abort.signal, pdf.current);
    }
    (async () => {
      try {
        const blob = await render(job);
        abort.signal.throwIfAborted();
        downloadChartPNG(blob, pdf.current ? job.filename.replace(/\.png$/i, '.pdf') : job.filename);
        setMessage((pdf.current ? 'PDF' : 'PNG') + ' 저장을 시작했습니다. 다운로드 목록을 확인해 주세요.');
      } catch (error) {
        if (abort.signal.aborted) return;
        setFailed(true);
        setMessage(
          error instanceof Error ? error.message : '이미지 저장에 실패했습니다. 다시 시도해 주세요.',
        );
      } finally {
        if (!abort.signal.aborted) {
          lock.current = false;
          setJob(null);
        }
      }
    })();
    return () => abort.abort();
  }, [job]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(''), 7000);
    return () => clearTimeout(id);
  }, [message]);
  return (
    <div className={s.control}>
      <button
        type="button"
        className={s.button}
        title={title}
        disabled={disabled || !!job}
        aria-busy={!!job}
        onClick={() => pngOnly ? start(false) : open(true)}
      >
        <Icon name="download" size={16} />
        <span>{job ? ('capture' in job ? '저장 중…' : '파일 만드는 중…') : pngOnly ? label : label.replace('PNG ', '').replace('이미지 ', '')}</span>
      </button>
      <Modal open={show} onClose={() => open(false)} title="내보내기" className="br-format">
        <div className="ds ds-stack">
          <p>{title}</p>
          <div className="ds-options">
            <button className="ds-gold" onClick={() => start(false)}>
              PNG 저장
            </button>
            <button onClick={() => start(true)}>PDF 저장</button>
          </div>
        </div>
      </Modal>
      {message && (
        <span className={s.message} role={failed ? 'alert' : 'status'}>
          {message}
        </span>
      )}
      {job && 'content' in job &&
        createPortal(
          <div ref={stage} className={s.stage} aria-hidden="true" inert data-image-stage>
            {job.content}
          </div>,
          document.body,
        )}
    </div>
  );
}
