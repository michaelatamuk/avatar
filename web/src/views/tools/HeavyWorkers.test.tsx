import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { DressTryOnPanel } from './DressTryOnPanel';
import { ErasePanel } from './ErasePanel';
import { ExpressPanel } from './ExpressPanel';
import { GazePanel } from './GazePanel';
import { MirrorMotionPanel } from './MirrorMotionPanel';
import { RestyleClipPanel } from './RestyleClipPanel';
import { ScribeTextPanel } from './ScribeTextPanel';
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
          note: 'Mirror samples frames locally and compares simple frame differences to estimate motion and changed regions. A local MediaPipe FaceLandmarker/HandLandmarker/PoseLandmarker worker adds face presence and body keypoints.',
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
    await screen.findByText(/MediaPipe FaceLandmarker\/HandLandmarker\/PoseLandmarker worker adds face presence/);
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

  it('uploads audio to Scribe for acoustic diarization and shows turns', async () => {
    let body: FormData | null = null;
    installFetchMock([
      {
        method: 'POST',
        path: '/api/scribe/audio',
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return {
            turns: [
              { order: 1, speaker: 'Speaker 1', text: 'Hello there', start_s: 0 },
              { order: 2, speaker: 'Speaker 2', text: 'Hi, how are you', start_s: 1.3 },
            ],
            speakers: ['Speaker 1', 'Speaker 2'],
            chapters: [{ order: 1, title: 'Hello there', start_turn: 1, end_turn: 2, summary: 'Hello there' }],
            speaker_count: 2,
            acoustic: true,
            label: 'Local acoustic diarization (segments + speaker embeddings)',
            note: 'Acoustic speaker labels from local ECAPA embeddings.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ScribeTextPanel />, { route: '/tools' });
    await screen.findByRole('heading', { name: 'Label speakers and chapters' });
    await user.upload(
      screen.getByLabelText('Audio for acoustic diarization'),
      new File(['fake-wav'], 'meeting.wav', { type: 'audio/wav' }),
    );
    await user.click(screen.getByRole('button', { name: 'Diarize audio' }));
    const result = await screen.findByLabelText('Scribe result');
    expect((body!.get('audio') as File).name).toBe('meeting.wav');
    expect(within(result).getByText('Speaker 1 (0s):')).toBeInTheDocument();
    expect(within(result).getByText('Speaker 2 (1.3s):')).toBeInTheDocument();
    expect(within(result).getByText('Hi, how are you')).toBeInTheDocument();
    expect(within(result).getByText('Local acoustic diarization (segments + speaker embeddings)')).toBeInTheDocument();
  });

  it('runs local AI restyle via the worker and shows the resulting clip', async () => {
    let body: FormData | null = null;
    installFetchMock([
      {
        path: '/api/restyle/presets',
        body: {
          presets: [{ id: 'warm', title: 'Warm', description: 'Warm tones' }],
          ffmpeg_available: true,
          label: 'Local colour filter + optional AI restyle',
          local_only: true,
          ai_generated: true,
          ai_available: true,
          ai_note: 'Local AI video restyle runs frame-wise diffusers img2img on the loopback worker.',
          note: 'Simple local ffmpeg colour filter presets.',
        },
      },
      {
        method: 'POST',
        path: '/api/restyle/clips/ai',
        status: 201,
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return {
            id: 'rst-ai1',
            mode: 'ai',
            preset: 'ai',
            preset_title: 'soft watercolor painting',
            prompt: 'soft watercolor painting',
            strength: 0.4,
            filename: 'clip.mp4',
            bytes: 4096,
            video_url: '/api/restyle/clips/rst-ai1',
            download_url: '/api/restyle/clips/rst-ai1?download=1',
            label: 'Local AI video restyle (frame-wise img2img)',
            note: 'Rendered locally on the loopback worker with frame-wise diffusers img2img then encoded with ffmpeg; may show temporal flicker; no cloud service is called.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<RestyleClipPanel />, { route: '/tools' });
    await screen.findByText(/Local AI video restyle runs frame-wise diffusers img2img/);
    const clipInput = screen.getByLabelText('Video clip');
    await user.upload(clipInput, new File(['fake-mp4'], 'clip.mp4', { type: 'video/mp4' }));
    await user.type(screen.getByLabelText('AI restyle prompt'), 'soft watercolor painting');
    await user.clear(screen.getByLabelText('AI restyle strength'));
    await user.type(screen.getByLabelText('AI restyle strength'), '0.4');
    await user.click(screen.getByRole('button', { name: 'Restyle with AI' }));
    const result = await screen.findByLabelText('Restyle clip result');
    expect((body!.get('file') as File).name).toBe('clip.mp4');
    expect(body!.get('prompt')).toBe('soft watercolor painting');
    expect(body!.get('strength')).toBe('0.4');
    expect(within(result).getByText('Local AI video restyle (frame-wise img2img)')).toBeInTheDocument();
    expect(within(result).getByLabelText('Restyled clip')).toHaveAttribute(
      'src',
      '/api/restyle/clips/rst-ai1',
    );
  });

  it('shows a Dress try-on result image from the local worker', async () => {
    installFetchMock([
      {
        path: '/api/dress/info',
        body: {
          label: 'Local cutout overlay try-on (geometric heuristic)',
          local_only: true,
          available: true,
          needs_local_tryon_worker: false,
          worker: {},
          note: 'This is a geometric garment overlay, not a neural try-on model; no cloud call is made.',
        },
      },
      {
        method: 'POST',
        path: '/api/dress/tryons',
        status: 201,
        body: {
          id: 'drt-1',
          image_url: '/api/dress/tryons/drt-1',
          label: 'Local cutout overlay try-on (geometric heuristic)',
          note: 'This is a geometric garment overlay, not a neural try-on model; no cloud call is made.',
          created_at: NOW,
        },
      },
    ]);
    const { user } = renderWithProviders(<DressTryOnPanel />, { route: '/tools' });
    await screen.findByText(/geometric garment overlay/);
    await user.upload(
      screen.getByLabelText('Person photo'),
      new File(['fake-png'], 'person.png', { type: 'image/png' }),
    );
    await user.upload(
      screen.getByLabelText('Garment image'),
      new File(['fake-png'], 'shirt.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Try on garment' }));
    const result = await screen.findByLabelText('Dress try-on result');
    expect(within(result).getByAltText('Virtual try-on result')).toHaveAttribute(
      'src',
      '/api/dress/tryons/drt-1',
    );
  });

  it('animates an expression through the local worker and shows the MP4', async () => {
    let body: FormData | null = null;
    installFetchMock([
      {
        path: '/api/express/info',
        body: {
          label: 'Local expression animation (landmark warp heuristic)',
          local_only: true,
          worker_required: true,
          available: true,
          needs_local_express_worker: false,
          worker: {},
          note: 'Expression animation uses a local MediaPipe landmark + OpenCV warp heuristic.',
        },
      },
      {
        method: 'POST',
        path: '/api/express/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return {
            id: 'exp-1',
            video_url: '/api/express/clips/exp-1',
            download_url: '/api/express/clips/exp-1?download=1',
            source_kind: 'image',
            audio_muxed: true,
            label: 'Local expression animation (landmark warp heuristic)',
            note: 'Local heuristic expression animation; not a neural EMO model.',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ExpressPanel />, { route: '/tools' });
    await screen.findByText(/MediaPipe landmark \+ OpenCV warp heuristic/);
    await user.upload(
      screen.getByLabelText('Video or image to animate'),
      new File(['fake-png'], 'portrait.png', { type: 'image/png' }),
    );
    await user.type(screen.getByLabelText('Expression prompt'), 'warm smile');
    await user.upload(
      screen.getByLabelText('Audio for mouth sync'),
      new File(['RIFF'], 'line.wav', { type: 'audio/wav' }),
    );
    await user.click(screen.getByRole('button', { name: 'Animate expression' }));
    const result = await screen.findByLabelText('Express result');
    expect((body!.get('media') as File).name).toBe('portrait.png');
    expect((body!.get('audio') as File).name).toBe('line.wav');
    expect(body!.get('prompt')).toBe('warm smile');
    expect(within(result).getByLabelText('Animated expression clip')).toHaveAttribute(
      'src',
      '/api/express/clips/exp-1',
    );
    expect(within(result).getByRole('link', { name: 'Download MP4' })).toHaveAttribute(
      'href',
      '/api/express/clips/exp-1?download=1',
    );
  });

  it('adjusts gaze through the local worker and shows the result image', async () => {
    let body: FormData | null = null;
    installFetchMock([
      {
        path: '/api/gaze/info',
        body: {
          label: 'Local gaze adjustment (geometric iris warp heuristic)',
          local_only: true,
          worker_required: true,
          available: true,
          needs_local_gaze_worker: false,
          worker: {},
          directions: ['center', 'camera', 'left', 'right', 'up', 'down'],
          note: 'Gaze adjustment uses a local MediaPipe iris landmark + OpenCV warp heuristic.',
        },
      },
      {
        method: 'POST',
        path: '/api/gaze/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return {
            id: 'gzc-1',
            kind: 'image',
            direction: 'left',
            image_url: '/api/gaze/clips/gzc-1',
            media_url: '/api/gaze/clips/gzc-1',
            download_url: '/api/gaze/clips/gzc-1?download=1',
            label: 'Local gaze adjustment (geometric iris warp heuristic)',
            note: 'Local heuristic gaze adjustment; geometric heuristic, not DeepVOG.',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<GazePanel />, { route: '/tools' });
    await screen.findByText(/MediaPipe iris landmark \+ OpenCV warp heuristic/);
    await user.upload(
      screen.getByLabelText('Presenter clip or image'),
      new File(['fake-png'], 'presenter.png', { type: 'image/png' }),
    );
    await user.selectOptions(screen.getByLabelText('Gaze direction'), 'left');
    await user.click(screen.getByRole('button', { name: 'Redirect gaze' }));
    const result = await screen.findByLabelText('Gaze result');
    expect((body!.get('media') as File).name).toBe('presenter.png');
    expect(body!.get('direction')).toBe('left');
    expect(within(result).getByAltText('Gaze-adjusted image')).toHaveAttribute(
      'src',
      '/api/gaze/clips/gzc-1',
    );
    expect(within(result).getByRole('link', { name: 'Download result' })).toHaveAttribute(
      'href',
      '/api/gaze/clips/gzc-1?download=1',
    );
  });
});
