// Eksport diagramu (D-87): SVG to oczyszczony wynik renderu; PNG rysowany z tego SVG na canvas
// (etykiety są czystym SVG, bez foreignObject, więc canvas nie jest „skażony” i daje się zapisać).

/** Nazwa pliku z tytułu: litery, cyfry, „-”; bez znaków niedozwolonych w nazwach plików. */
export function fileName(title: string, ext: 'svg' | 'png'): string {
  const base = title
    .normalize('NFC')
    .trim()
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, '')
    .replace(/\s+/g, '-')
    .slice(0, 100);
  return `${base || 'diagram'}.${ext}`;
}

/** Wymiary z viewBox (Mermaid ustawia go zawsze); zapasowo 800×600. */
export function svgSize(svg: string): { width: number; height: number } {
  const m = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(svg);
  const width = m?.[1] ? Number(m[1]) : 800;
  const height = m?.[2] ? Number(m[2]) : 600;
  return { width: Math.max(1, Math.ceil(width)), height: Math.max(1, Math.ceil(height)) };
}

function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSvg(svg: string, title: string): void {
  save(
    new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], { type: 'image/svg+xml' }),
    fileName(title, 'svg'),
  );
}

/** PNG w skali 2× z tłem strony (ciemny motyw zostaje ciemny). */
export async function downloadPng(svg: string, title: string, scale = 2): Promise<void> {
  const { width, height } = svgSize(svg);
  const img = new Image();
  img.decoding = 'async';
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d is not available');
  ctx.fillStyle = getComputedStyle(document.body).backgroundColor || '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG export failed');
  save(blob, fileName(title, 'png'));
}
