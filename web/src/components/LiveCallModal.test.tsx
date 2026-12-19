import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { LiveCallModal } from './LiveCallModal';
import { makePersona } from '../test/fixtures';
import { renderWithProviders } from '../test/render';

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = FakeWebSocket.OPEN;
  binaryType = 'arraybuffer';
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: Event) => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.(new Event('close'));
  });

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
}

class FakeAudioContext {
  state = 'running';
  sampleRate = 16000;
  destination = {};
  addEventListener = vi.fn();
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
  createScriptProcessor = vi.fn(() => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    onaudioprocess: null,
  }));
  createGain = vi.fn(() => ({
    gain: { value: 0 },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }));
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => {
    this.state = 'closed';
    return Promise.resolve();
  });
}

function installMediaMocks() {
  const stop = vi.fn();
  const track = { stop, readyState: 'live', enabled: true };
  const stream = {
    getTracks: () => [track],
    getAudioTracks: () => [track],
  };
  const getUserMedia = vi.fn(() => Promise.resolve(stream));
  Object.defineProperty(window.navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
  vi.stubGlobal('WebSocket', FakeWebSocket as unknown as typeof WebSocket);
  vi.stubGlobal('AudioContext', FakeAudioContext as unknown as typeof AudioContext);
  return { stop, getUserMedia };
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWebSocket.instances = [];
});

describe('LiveCallModal', () => {
  it('asks before ending an active call and releases media when confirmed', async () => {
    FakeWebSocket.instances = [];
    const { stop } = installMediaMocks();
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <LiveCallModal persona={makePersona()} conversationId="conv-1" onClose={onClose} />,
    );
    await waitFor(() => expect(FakeWebSocket.instances.length).toBe(1));
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: /Talk with Nova/ })).toBeInTheDocument(),
    );
    const socket = FakeWebSocket.instances[0];
    act(() => {
      socket.onmessage?.(
        new MessageEvent('message', { data: JSON.stringify({ type: 'state', state: 'listening' }) }),
      );
    });

    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    const banner = screen.getByText(/End this live call/).closest('.end-call-confirm');
    expect(banner).not.toBeNull();
    await user.click(within(banner as HTMLElement).getByRole('button', { name: 'End call' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalled();
    expect(socket.close).toHaveBeenCalled();
  });

  it('keeps talking when the confirmation is dismissed and cleans up on unmount', async () => {
    FakeWebSocket.instances = [];
    const { stop } = installMediaMocks();
    const onClose = vi.fn();
    const { user, unmount } = renderWithProviders(
      <LiveCallModal persona={makePersona()} conversationId="conv-1" onClose={onClose} />,
    );
    await waitFor(() => expect(FakeWebSocket.instances.length).toBe(1));
    const socket = FakeWebSocket.instances[0];
    act(() => {
      socket.onmessage?.(
        new MessageEvent('message', { data: JSON.stringify({ type: 'state', state: 'listening' }) }),
      );
    });
    const endButtons = screen.getAllByRole('button', { name: 'End call' });
    await user.click(endButtons[endButtons.length - 1]);
    await user.click(screen.getByRole('button', { name: 'Keep talking' }));
    expect(screen.queryByText(/End this live call/)).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    unmount();
    expect(stop).toHaveBeenCalled();
    expect(socket.close).toHaveBeenCalled();
  });
});
