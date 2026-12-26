import { afterEach, expect, test, vi } from 'vitest';
import { scanVisitCode } from '../../src/ui/visitCamera';

function camera() {
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const video = {
    srcObject: null,
    play: vi.fn().mockResolvedValue(undefined),
    videoWidth: 640,
    videoHeight: 480,
  } as unknown as HTMLVideoElement;
  const read = vi.fn();
  const failed = vi.fn();
  const life = new AbortController();
  return { track, stream, video, read, failed, life };
}

afterEach(() => vi.unstubAllGlobals());

test('a scan stops the camera before passing the code on', async () => {
  const { track, stream, video, read, failed, life } = camera();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  vi.stubGlobal('BarcodeDetector', class {
    async detect() { return [{ rawValue: 'test code' }]; }
  });
  read.mockImplementation(() => expect(track.stop).toHaveBeenCalledTimes(1));
  scanVisitCode(video, 'environment', life.signal, read, failed);
  await vi.waitFor(() => expect(read).toHaveBeenCalledWith('test code'));
  expect(video.srcObject).toBeNull();
  expect(failed).not.toHaveBeenCalled();
});

test('closing or swapping while permission is pending stops any late stream', async () => {
  const { track, stream, video, read, failed, life } = camera();
  let allow!: (stream: unknown) => void;
  const permission = new Promise(resolve => { allow = resolve; });
  const getUserMedia = vi.fn().mockReturnValue(permission);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  scanVisitCode(video, 'user', life.signal, read, failed);
  expect(getUserMedia).toHaveBeenCalledWith({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
  });
  life.abort();
  allow(stream);
  await vi.waitFor(() => expect(track.stop).toHaveBeenCalledTimes(1));
  expect(video.play).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  expect(failed).not.toHaveBeenCalled();
});

test('a preview error switches off the stream and reports a camera problem', async () => {
  const { track, stream, video, read, failed, life } = camera();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
  vi.mocked(video.play).mockRejectedValue(new Error('Camera ended'));
  scanVisitCode(video, 'environment', life.signal, read, failed);
  await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(video.srcObject).toBeNull();
  expect(read).not.toHaveBeenCalled();
});
