import jsQR from 'jsqr';

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats: string[] }): NativeBarcodeDetector;
}

let cachedDetector: NativeBarcodeDetector | null | undefined;

function getNativeBarcodeDetector(): NativeBarcodeDetector | null {
  if (cachedDetector !== undefined) return cachedDetector;
  if (typeof window === 'undefined') {
    cachedDetector = null;
    return null;
  }
  const ctor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }).BarcodeDetector;
  if (!ctor) {
    cachedDetector = null;
    return null;
  }
  try {
    cachedDetector = new ctor({ formats: ['qr_code'] });
  } catch {
    cachedDetector = null;
  }
  return cachedDetector;
}

function decodeImageDataWithJsQr(imageData: ImageData): string | null {
  if (!imageData || imageData.width === 0 || imageData.height === 0) return null;
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  const text = result?.data?.trim();
  return text ? text : null;
}

/**
 * Dual-tier live video QR decoder:
 * 1) Hardware/browser BarcodeDetector fast-path when exposed.
 * 2) Pure-JS jsQR RGBA canvas decoder fallback (works across desktop browsers & Android WebView).
 */
export async function decodeQrFromVideoFrame(
  video: HTMLVideoElement,
  canvas?: HTMLCanvasElement | null
): Promise<string | null> {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }

  // Tier 1: Native BarcodeDetector fast-path
  const detector = getNativeBarcodeDetector();
  if (detector) {
    try {
      const codes = await detector.detect(video);
      const raw = codes?.[0]?.rawValue?.trim();
      if (raw) return raw;
    } catch {
      // Fall through to jsQR canvas decode
    }
  }

  // Tier 2: Offscreen canvas frame grab + jsQR
  const targetCanvas = canvas || document.createElement('canvas');
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const vw = video.videoWidth;
  const vh = video.videoHeight;

  // First scan centered square ROI (speeds up decoding & isolates viewfinder content)
  const cropSide = Math.max(120, Math.round(Math.min(vw, vh) * 0.72));
  const sx = Math.max(0, Math.round((vw - cropSide) / 2));
  const sy = Math.max(0, Math.round((vh - cropSide) / 2));
  const sampleSize = Math.min(540, cropSide);

  targetCanvas.width = sampleSize;
  targetCanvas.height = sampleSize;
  ctx.drawImage(video, sx, sy, cropSide, cropSide, 0, 0, sampleSize, sampleSize);

  const roiHit = decodeImageDataWithJsQr(ctx.getImageData(0, 0, sampleSize, sampleSize));
  if (roiHit) return roiHit;

  // Fallback: full video frame scaled down for fast edge/far scans
  const maxDim = 720;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const fw = Math.max(1, Math.round(vw * scale));
  const fh = Math.max(1, Math.round(vh * scale));
  targetCanvas.width = fw;
  targetCanvas.height = fh;
  ctx.drawImage(video, 0, 0, vw, vh, 0, 0, fw, fh);

  return decodeImageDataWithJsQr(ctx.getImageData(0, 0, fw, fh));
}

/**
 * Decodes a QR code from an uploaded image/screenshot file using BarcodeDetector or jsQR.
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  if (!file) return null;

  const detector = getNativeBarcodeDetector();
  if (detector && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const codes = await detector.detect(bitmap);
        const raw = codes?.[0]?.rawValue?.trim();
        if (raw) return raw;
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to canvas + jsQR
    }
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const width = Math.max(1, Math.round((img.naturalWidth || 300) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || 300) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(decodeImageDataWithJsQr(ctx.getImageData(0, 0, width, height)));
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}
