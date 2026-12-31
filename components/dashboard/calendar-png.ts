// Keep long mobile lists inside browser canvas limits without cropping the last week.
export function calendarPixelRatio(width: number, height: number) {
  return Math.min(2, 16000 / Math.max(width, height), Math.sqrt(14_000_000 / (width * height)));
}

async function encode(canvas: HTMLCanvasElement) {
  try {
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob?.size ? resolve(blob) : reject(new Error('PNG 변환 실패')), 'image/png');
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function captureCalendarPNG(panel: HTMLElement, signal: AbortSignal) {
  const parent = panel.parentElement;
  const bounds = panel.getBoundingClientRect();
  if (!parent || !bounds.width || !bounds.height) throw new Error('달력이 표시된 뒤 다시 저장해 주세요.');

  // Freeze the selected month, expanded details and filters before the first await.
  // Keep the same ancestors so responsive rules, font settings and palette apply.
  const stage = document.createElement('div');
  stage.inert = true;
  stage.setAttribute('aria-hidden', 'true');
  stage.style.cssText = 'position:fixed;top:0;left:-100000px;pointer-events:none';
  const frame = document.createElement('div');
  frame.lang = document.documentElement.lang || 'ko';
  frame.style.width = bounds.width + 'px';
  frame.style.backgroundColor = 'var(--background, #090a0c)';
  const copy = panel.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { margin: '0', width: '100%', maxWidth: 'none', boxSizing: 'border-box' });
  frame.append(copy);
  stage.append(frame);
  parent.append(stage);

  try {
    const [{ toCanvas }] = await Promise.all([import('html-to-image'), document.fonts.ready]);
    signal.throwIfAborted();

    // At tablet widths the five trading columns can be wider than the scrollport.
    // Widen the copy only by that overflow, without switching breakpoints on the page.
    const scroll = copy.querySelector<HTMLElement>('.calendar-scroll');
    if (scroll && scroll.clientWidth && scroll.scrollWidth > scroll.clientWidth) {
      frame.style.width = (bounds.width + scroll.scrollWidth - scroll.clientWidth) + 'px';
      scroll.style.overflow = 'visible';
    }
    const rect = frame.getBoundingClientRect();
    const width = Math.ceil(rect.width), height = Math.ceil(rect.height);
    if (!width || !height) throw new Error('달력 크기를 확인할 수 없습니다. 다시 저장해 주세요.');

    const pixelRatio = calendarPixelRatio(width, height);
    const render = async (ratio: number) => {
      const canvas = await toCanvas(frame, {
        width, height, pixelRatio: ratio,
        filter: node => !(node instanceof Element) || getComputedStyle(node).display !== 'none',
      });
      return encode(canvas);
    };
    try {
      return await render(pixelRatio);
    } catch {
      signal.throwIfAborted();
      // Retry once with a smaller backing canvas on memory-constrained devices.
      return await render(Math.min(1, pixelRatio * 0.75));
    }
  } catch {
    signal.throwIfAborted();
    throw new Error('달력 이미지를 만들지 못했습니다. 잠시 후 다시 저장해 주세요.');
  } finally {
    stage.remove();
  }
}
