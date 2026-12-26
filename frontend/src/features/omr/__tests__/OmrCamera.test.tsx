import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { OmrUploadModal } from '../components/OmrUploadModal';
import { uploadOmrScansApi } from '../omr.api';

vi.mock('../omr.api', () => ({ uploadOmrScansApi: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function openScanner() {
  const onCameraUpload = vi.fn();
  const onClose = vi.fn();
  render(<OmrUploadModal initialMode="camera" examId="exam-2" totalQuestions={60}
    onCameraUpload={onCameraUpload} onClose={onClose} onSuccess={vi.fn()} />);
  return { onCameraUpload, onClose };
}

it('lets the teacher choose files when camera permission is denied', async () => {
  const user = userEvent.setup();
  const getUserMedia = vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  openScanner();
  expect(await screen.findByRole('alert')).toHaveTextContent('cấp quyền camera');
  await user.click(screen.getByRole('button', { name: 'Về tải ảnh' }));
  expect(screen.getByRole('combobox')).toHaveTextContent('OLMS Nhiều trang');
  expect(uploadOmrScansApi).not.toHaveBeenCalled();
});

it('sends each photo immediately, retries the same JPEG and releases the camera on Escape', async () => {
  const user = userEvent.setup();
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1080);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1920);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return {
      canvas: this,
      drawImage: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray(300 * 424 * 4) }),
    } as unknown as CanvasRenderingContext2D;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(fn => fn(new Blob(['jpeg'])));
  const upload = vi.mocked(uploadOmrScansApi);
  upload.mockRejectedValueOnce(new Error('Mất kết nối')).mockResolvedValueOnce({
    success: true, code: 'SCANS_UPLOADED', message: '',
    data: { uploaded_count: 1, processed_count: 1, errors: [], scans: [] },
  });
  const { onCameraUpload, onClose } = openScanner();
  expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
    video: expect.objectContaining({ facingMode: { ideal: 'environment' } }), audio: false,
  }));
  await user.click(screen.getByRole('checkbox', { name: 'Tự chụp' }));
  const shutter = screen.getByRole('button', { name: 'Chụp' });
  await waitFor(() => expect(shutter).toBeEnabled());
  await user.click(shutter);
  expect(await screen.findByRole('alert')).toHaveTextContent('Mất kết nối');
  expect(shutter).toBeDisabled();
  expect(upload).toHaveBeenCalledWith('exam-2', [expect.objectContaining({ type: 'image/jpeg' })],
    'OLMS_STANDARD_MULTI', expect.any(AbortSignal), { asyncProcess: true });
  await user.click(screen.getByRole('button', { name: 'Thử gửi lại' }));
  expect(await screen.findByText('Đã gửi 1 ảnh')).toBeInTheDocument();
  expect(upload.mock.calls[1][1][0]).toBe(upload.mock.calls[0][1][0]);
  await user.keyboard('{Escape}');
  expect(onCameraUpload).toHaveBeenCalledWith(1, 0);
  expect(onClose).toHaveBeenCalledOnce();
  expect(track.stop).toHaveBeenCalled();
});
