export interface QrPixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** RGBA pixels, including four quiet modules on every side. Can be drawn with putImageData. */
export async function drawQr(code: string, scale = 5): Promise<QrPixels & { version: number }> {
  if (code.length === 0 || code.length > 2_000 || !Number.isInteger(scale) || scale < 1 || scale > 12) {
    throw new Error('Invalid visit QR size');
  }
  const { default: qrcode } = await import('qrcode-generator');
  const qr = qrcode(0, 'M');
  qr.addData(code, 'Byte');
  qr.make();
  const modules = qr.getModuleCount();
  const width = (modules + 8) * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (!qr.isDark(row, col)) continue;
      for (let y = (row + 4) * scale; y < (row + 5) * scale; y++) {
        for (let x = (col + 4) * scale; x < (col + 5) * scale; x++) {
          const offset = (y * width + x) * 4;
          data[offset] = data[offset + 1] = data[offset + 2] = 0;
        }
      }
    }
  }
  return { data, width, height: width, version: (modules - 17) / 4 };
}

export async function readQr({ data, width, height }: QrPixels): Promise<string | null> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0
    || width * height > 4_194_304 || data.length !== width * height * 4) return null;
  const { default: jsQR } = await import('jsqr');
  return jsQR(data, width, height)?.data ?? null;
}
