import { readQr } from '../net/qr';

type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

/** Without a size many cameras give 640 x 480, too coarse to read a code from another screen. */
const SIZE = { width: { ideal: 1280 }, height: { ideal: 720 } };

/**
 * Runs a task with the camera on. Browsers put a device's real address in a code only once the camera is allowed (some only
 * while it runs); the pictures are not looked at. Undefined: the camera could not open.
 */
export async function withCamera<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T | undefined> {
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); }
  catch { return undefined; }
  try { return signal.aborted ? undefined : await task(); }
  finally { stream.getTracks().forEach(track => track.stop()); }
}

export function scanVisitCode(
  video: HTMLVideoElement, facingMode: 'user' | 'environment', signal: AbortSignal,
  read: (code: string) => void, failed: () => void,
): void {
  let stream: MediaStream | undefined;
  let timer = 0;
  const stop = () => {
    signal.removeEventListener('abort', stop);
    clearTimeout(timer);
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  };
  if (signal.aborted) return;
  signal.addEventListener('abort', stop, { once: true });

  async function start(): Promise<void> {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode, ...SIZE }, audio: false });
    if (signal.aborted) { stop(); return; }
    video.srcObject = stream;
    await video.play();
    const NativeDetector = (globalThis as typeof globalThis & { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    let detector: Detector | undefined;
    try { if (NativeDetector) detector = new NativeDetector({ formats: ['qr_code'] }); }
    catch { /* This device can use the bundled reader. */ }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const pass = async (): Promise<void> => {
      if (signal.aborted) return;
      let code: string | null = null;
      if (video.videoWidth > 0) {
        if (detector) {
          try { code = (await detector.detect(video))[0]?.rawValue ?? null; }
          catch { detector = undefined; }
        }
        if (!detector && context) {
          const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          code = await readQr(context.getImageData(0, 0, canvas.width, canvas.height));
        }
      }
      if (signal.aborted) return;
      if (code) { stop(); read(code); }
      else timer = window.setTimeout(() => void pass().catch(error), 120);
    };
    for (const track of stream.getVideoTracks()) track.addEventListener('ended', error, { signal, once: true });
    await pass();
  }

  function error(): void {
    stop();
    if (!signal.aborted) failed();
  }

  void start().catch(error);
}
