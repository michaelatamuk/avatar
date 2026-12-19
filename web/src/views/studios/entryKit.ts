import QRCode from 'qrcode';

export interface EntryKitInput {
  venue: string;
  title: string;
  payload: string;
  label: string;
  disclosure: string;
  curator?: string;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Render a printable QR poster (portrait) or table tent (landscape) as a PNG data URL.
 * Falls back to the bare QR image when canvas drawing is unavailable (for example in tests).
 */
export async function renderEntryKitPng(
  input: EntryKitInput,
  layout: 'poster' | 'tent',
): Promise<string> {
  const qrSize = layout === 'poster' ? 560 : 420;
  const qrDataUrl = await QRCode.toDataURL(input.payload, {
    width: qrSize,
    margin: 1,
    color: { dark: '#120d1c', light: '#fff7ef' },
  });
  if (typeof document === 'undefined') return qrDataUrl;
  const canvas = document.createElement('canvas');
  const width = layout === 'poster' ? 1000 : 1400;
  const height = layout === 'poster' ? 1414 : 900;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return qrDataUrl;
  ctx.fillStyle = '#120d1c';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff7ef';
  ctx.fillRect(40, 40, width - 80, height - 80);
  ctx.fillStyle = '#120d1c';
  ctx.font = '700 64px Georgia, serif';
  ctx.fillText(input.title.slice(0, 28), 90, 150);
  ctx.font = '600 34px system-ui, sans-serif';
  ctx.fillStyle = '#5a4d66';
  ctx.fillText(input.venue.slice(0, 42), 90, 205);
  ctx.font = '700 44px system-ui, sans-serif';
  ctx.fillStyle = '#120d1c';
  ctx.fillText('Ask our AI docent', 90, 290);
  const qrImage = new Image();
  await new Promise<void>((resolve) => {
    qrImage.onload = () => resolve();
    qrImage.onerror = () => resolve();
    qrImage.src = qrDataUrl;
  });
  const qrX = layout === 'poster' ? 220 : 860;
  const qrY = layout === 'poster' ? 340 : 250;
  ctx.drawImage(qrImage, qrX, qrY, qrSize, qrSize);
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.fillStyle = '#3c3146';
  const infoX = layout === 'poster' ? 90 : 90;
  let infoY = layout === 'poster' ? 960 : 520;
  const maxWidth = layout === 'poster' ? 820 : 640;
  wrapText(ctx, input.label, maxWidth).forEach((line) => {
    ctx.fillText(line, infoX, infoY);
    infoY += 40;
  });
  ctx.font = '500 26px system-ui, sans-serif';
  ctx.fillStyle = '#5a4d66';
  wrapText(ctx, input.disclosure, maxWidth).forEach((line) => {
    ctx.fillText(line, infoX, infoY + 10);
    infoY += 36;
  });
  if (input.curator) {
    ctx.fillText(`Curator: ${input.curator}`, infoX, infoY + 30);
  }
  ctx.font = '500 22px monospace';
  ctx.fillStyle = '#5a4d66';
  const urlLines = wrapText(ctx, input.payload, width - 180);
  urlLines.slice(0, 2).forEach((line, index) => {
    ctx.fillText(line, 90, height - 150 + index * 30);
  });
  return canvas.toDataURL('image/png');
}
