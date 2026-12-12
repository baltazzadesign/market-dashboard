// Single sheet using the exact same raster as the PNG renderer. Offsets are in bytes.
export function sheetPDF(jpeg: Blob, width: number, height: number) {
  const w = 720,
    h = Math.round((height / width) * w),
    parts: BlobPart[] = [],
    offsets: number[] = [];
  let pos = 0;
  function append(chunk: string | Blob) {
    parts.push(chunk);
    pos += typeof chunk === 'string' ? chunk.length : chunk.size;
  }
  function obj(n: number, content: string) {
    offsets.push(pos);
    append(n + ' 0 obj\n' + content + '\nendobj\n');
  }
  append('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(
    3,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
      w +
      ' ' +
      h +
      '] /Resources << /XObject << /Pic 5 0 R >> >> /Contents 4 0 R >>',
  );
  const stream = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Pic Do Q\n';
  obj(4, '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
  offsets.push(pos);
  append(
    '5 0 obj\n<< /Type /XObject /Subtype /Image /Width ' +
      width +
      ' /Height ' +
      height +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
      jpeg.size +
      ' >>\nstream\n',
  );
  append(jpeg);
  append('\nendstream\nendobj\n');
  const start = pos;
  append(
    'xref\n0 6\n0000000000 65535 f \n' +
      offsets.map((x) => String(x).padStart(10, '0') + ' 00000 n \n').join('') +
      'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
      start +
      '\n%%EOF\n',
  );
  return new Blob(parts, { type: 'application/pdf' });
}
