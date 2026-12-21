import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ErasePanel } from './ErasePanel';
import { MirrorMotionPanel } from './MirrorMotionPanel';
import { SensePanel } from './SensePanel';
import { SketchPanel } from './SketchPanel';

const NOW = '2026-01-15T10:00:00Z';

describe('Local heavy workers UI', () => {
  it('renders a sketch result from the local worker with preview and download', async () => {
    let renderBody: FormData | null = null;
    installFetchMock([
      {
        path: '/api/sketch/info',
        body: {
          label: 'Sketch preview only',
          local_only: true,
          worker_required: true,
          available: true,
          preview_available: true,
          needs_local_sketch_worker: false,
          worker: {},
          note: 'Sketch preview only; generated image needs local sketch/ControlNet worker',
          render_note: 'Local sketch/ControlNet worker is ready; sketch-conditioned generation runs locally.',
        },
      },
      {
        method: 'POST',
        path: '/api/sketch/render',
        body: (request: RecordedRequest) => {
          renderBody = request.body as FormData;
          return {
            id: 'skr-1',
            filename: 'drawing.png',
            prompt: 'a lantern cabin',
            width: 512,
            height: 512,
            bytes: 4096,
            format: 'png',
            image_url: '/api/sketch/renders/skr-1',
            download_url: '/api/sketch/renders/skr-1/download',
            label: 'Local sketch render (ControlNet)',
            note: 'Rendered locally from the sketch with lineart ControlNet on the local worker; no cloud call was made.',
            local_only: true,
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<SketchPanel />, { route: '/tools' });
    await screen.findByText('Local sketch/ControlNet worker is ready; sketch-conditioned generation runs locally.');
    await user.upload(
      screen.getByLabelText('Sketch image'),
      new File(['fake-png'], 'drawing.png', { type: 'image/png' }),
    );
    await user.type(screen.getByLabelText('Sketch prompt'), 'a lantern cabin');
    await user.click(screen.getByRole('button', { name: 'Generate from sketch' }));
    const result = await screen.findByLabelText('Sketch render result');
    expect((renderBody!.get('sketch') as File).name).toBe('drawing.png');
    expect(renderBody!.get('prompt')).toBe('a lantern cabin');
    expect(within(result).getByText('Local sketch render (ControlNet)')).toBeInTheDocument();
    expect(within(result).getByAltText('Sketch render')).toHaveAttribute(
      'src',
      '/api/sketch/renders/skr-1',
    );
    expect(within(result).getByRole('link', { name: 'Download render PNG' })).toHaveAttribute(
      'href',
      '/api/sketch/renders/skr-1/download',
    );
  });

  it('uploads an erase mask and shows the locally erased image', async () => {
    let imageBody: FormData | null = null;
    installFetchMock([
      {
        method: 'POST',
        path: '/api/erase/images',
        status: 201,
        body: (request: RecordedRequest) => {
          imageBody = request.body as FormData;
          return {
            id: 'ers-1',
            filename: 'photo.png',
            width: 64,
            height: 48,
            bytes: 2048,
            format: 'png',
            image_url: '/api/erase/images/ers-1',
            download_url: '/api/erase/images/ers-1/download',
            label: 'Local LaMa inpainting',
            note: 'The marked white mask area was removed locally with SimpleLama (LaMa) on the local worker; no cloud call was made.',
            local_only: true,
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ErasePanel />, { route: '/tools' });
    await screen.findByRole('heading', { name: 'Remove an object from an image or video' });
    await user.upload(
      screen.getByLabelText('Media to erase'),
      new File(['fake-png'], 'photo.png', { type: 'image/png' }),
    );
    await user.upload(
      screen.getByLabelText('Mask image'),
      new File(['fake-mask'], 'mask.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Erase object' }));
    const result = await screen.findByLabelText('Erase result');
    expect((imageBody!.get('image') as File).name).toBe('photo.png');
    expect((imageBody!.get('mask') as File).name).toBe('mask.png');
    expect(within(result).getByText('Local LaMa inpainting')).toBeInTheDocument();
    expect(within(result).getByAltText('Erased image')).toHaveAttribute(
      'src',
      '/api/erase/images/ers-1',
    );
    expect(within(result).getByRole('link', { name: 'Download PNG' })).toHaveAttribute(
      'href',
      '/api/erase/images/ers-1/download',
    );
  });

  it('shows local audio emotion, prosody and MediaPipe face signals results', async () => {
    installFetchMock([
      {
        method: 'POST',
        path: '/api/sense/analyze-audio',
        body: {
          label: 'Local audio emotion/prosody',
          method: 'transformers audio-classification + numpy prosody',
          note: 'Local wav2vec2 emotion classifier plus simple numpy energy/pitch prosody; not a clinical, deception or personality assessment.',
          local_only: true,
          worker_required: true,
          model: 'superb/wav2vec2-base-superb-er',
          audio_model_used: true,
          emotion: {
            top: 'neutral',
            top_score: 0.82,
            labels: [{ label: 'neutral', raw_label: 'neu', score: 0.82 }],
          },
          prosody: { duration_s: 0.3, pitch_hz: 165, silence_ratio: 0.1, energy_variation: 0.2 },
        },
      },
      {
        method: 'POST',
        path: '/api/sense/analyze-face',
        body: {
          label: 'Local MediaPipe face signals',
          method: 'mediapipe face_landmarker',
          note: 'MediaPipe FaceLandmarker landmarks and blendshapes with simple geometric heuristics for head pose, gaze proxy and smile; not emotion recognition or a clinical measurement.',
          local_only: true,
          worker_required: true,
          model: 'MediaPipe FaceLandmarker',
          frames_analyzed: 1,
          frames_with_face: 1,
          face_detected: true,
          face_presence_ratio: 1,
          eye_contact_ratio: 0.9,
          smile_score: 0.35,
          head: { yaw: 0.05, pitch: -0.02, roll: 1.5 },
          media_type: 'image',
        },
      },
    ]);
    const { user } = renderWithProviders(<SensePanel />, { route: '/tools' });
    await screen.findByRole('heading', { name: 'Check transcript heuristics' });
    await user.upload(
      screen.getByLabelText('Audio clip for emotion analysis'),
      new File(['fake-wav'], 'speech.wav', { type: 'audio/wav' }),
    );
    await user.click(screen.getByRole('button', { name: 'Analyze audio emotion' }));
    const audioResult = await screen.findByLabelText('Sense audio result');
    expect(within(audioResult).getByText('Local audio emotion/prosody')).toBeInTheDocument();
    expect(within(audioResult).getByText(/neutral \(82%\)/)).toBeInTheDocument();
    expect(within(audioResult).getByText('Pitch: 165 Hz')).toBeInTheDocument();

    await user.upload(
      screen.getByLabelText('Image or video for face signals'),
      new File(['fake-png'], 'face.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Analyze face signals' }));
    const faceResult = await screen.findByLabelText('Sense face result');
    expect(within(faceResult).getByText('Local MediaPipe face signals')).toBeInTheDocument();
    expect(within(faceResult).getByText('1/1 frame(s) with a face')).toBeInTheDocument();
    expect(within(faceResult).getByText('Eye-contact proxy: 90%')).toBeInTheDocument();
    expect(within(faceResult).getByText('Smile score: 35%')).toBeInTheDocument();
  });

  it('shows MediaPipe tracking signals inside the Mirror result', async () => {
    installFetchMock([
      {
        path: '/api/mirror/info',
        body: {
          label: 'Local frame-difference motion check',
          local_only: true,
          upload_images: true,
          upload_videos: true,
          tracking_available: true,
          worker: {},
          note: 'Mirror samples frames locally and compares simple frame differences to estimate motion and changed regions. A local MediaPipe FaceLandmarker worker adds face presence, eye-contact proxy and head-pose heuristics.',
        },
      },
      {
        method: 'POST',
        path: '/api/mirror/analyze',
        body: {
          id: 'mir-1',
          kind: 'image',
          filename: 'face.png',
          size_bytes: 1024,
          width: 64,
          height: 48,
          frames_sampled: 1,
          motion_score: 0,
          motion_level: 'not_applicable',
          motion_regions: [],
          tracking: {
            available: true,
            label: 'Local MediaPipe face signals',
            note: 'heuristics only',
            face_detected: true,
            frames_analyzed: 1,
            frames_with_face: 1,
            face_presence_ratio: 1,
            eye_contact_ratio: 0.9,
            smile_score: 0.4,
          },
          label: 'Local frame-difference motion check',
          note: 'Single image.',
          created_at: NOW,
        },
      },
    ]);
    const { user } = renderWithProviders(<MirrorMotionPanel />, { route: '/tools' });
    await screen.findByText(/MediaPipe FaceLandmarker worker adds face presence/);
    await user.upload(
      screen.getByLabelText('Video or image'),
      new File(['fake-png'], 'face.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Analyze motion' }));
    const tracking = await screen.findByLabelText('Mirror tracking result');
    expect(within(tracking).getByText('Local MediaPipe face signals')).toBeInTheDocument();
    expect(
      within(tracking).getByText(/Face presence 100% - eye-contact proxy 90% - smile score 40%/),
    ).toBeInTheDocument();
  });
});
