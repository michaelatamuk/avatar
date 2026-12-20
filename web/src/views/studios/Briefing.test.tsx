import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { BriefingStudio } from './BriefingStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const project = {
  id: 'brf-1',
  title: 'Launch sync',
  source_label: 'Weekly meeting',
  transcript: 'We agreed to launch the beta on Friday.\nWho will own support during launch?',
  analysis: null as Record<string, unknown> | null,
  label: 'Local briefing',
  note: 'Local-only briefing: extractor is a deterministic rule-based pass.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/briefing/projects/brf-1/page',
  export_url: '/api/briefing/projects/brf-1/export?format=html',
  json_url: '/api/briefing/projects/brf-1/export?format=json',
};

describe('Briefing Studio', () => {
  it('creates a briefing, analyzes a transcript locally and shows exports', async () => {
    const transcribed = {
      ...project,
      source_label: 'standup',
      transcript: 'We agreed to launch on Friday. Mara will send the invite list.',
      analysis: null,
    };
    const analyzed = {
      ...transcribed,
      analysis: {
        summary: ['We agreed to launch the beta on Friday.'],
        decisions: ['We agreed to launch the beta on Friday.'],
        actions: ['Mara will send the invite list.'],
        questions: ['Who will own support during launch?'],
        line_count: 2,
        method: 'rule-based-local',
        label: 'Basic local extractor',
      },
    };
    let briefBody: Record<string, unknown> | null = null;
    const markdown = '# Launch sync — briefing\n\n## Summary\n- Launch beta Friday\n';
    fetchMock = installFetchMock([
      { path: '/api/briefing/projects/brf-1/export?format=md', text: markdown },
      { path: '/api/briefing/projects', body: { projects: [] } },
      {
        method: 'PUT',
        path: '/api/briefing/projects/brf-1',
        body: (request: RecordedRequest) => {
          briefBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...transcribed,
            title: 'Friday sync review',
            source_label: 'Standup notes',
            analysis: null,
          };
        },
      },
      {
        method: 'POST',
        path: '/api/briefing/projects',
        status: 201,
        body: project,
      },
      {
        method: 'POST',
        path: '/api/briefing/projects/brf-1/transcribe',
        body: transcribed,
      },
      {
        method: 'POST',
        path: '/api/briefing/projects/brf-1/analyze',
        body: analyzed,
      },
    ]);
    const { user } = renderWithProviders(<BriefingStudio />, {
      route: '/studios/briefing',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Turn a transcript into a local briefing' });
    await user.type(screen.getByLabelText('Meeting or briefing title'), 'Launch sync');
    await user.type(screen.getByLabelText('Source label (optional)'), 'Weekly meeting');
    const transcript = screen.getByLabelText(/Transcript or notes/);
    await user.click(transcript);
    await user.paste(
      'We agreed to launch the beta on Friday.\nWho will own support during launch?',
    );
    await user.click(screen.getByRole('button', { name: 'Create briefing' }));

    const details = screen.getByRole('region', { name: 'Briefing details' });
    expect(within(details).getByRole('link', { name: 'Download HTML briefing' })).toHaveAttribute(
      'href',
      '/api/briefing/projects/brf-1/export?format=html',
    );
    expect(within(details).getByRole('link', { name: 'Download JSON' })).toHaveAttribute(
      'href',
      '/api/briefing/projects/brf-1/export?format=json',
    );
    expect(within(details).getByRole('link', { name: 'Download PDF briefing' })).toHaveAttribute(
      'href',
      '/api/briefing/projects/brf-1/export?format=pdf',
    );
    expect(within(details).getByRole('link', { name: 'Download Markdown' })).toHaveAttribute(
      'href',
      '/api/briefing/projects/brf-1/export?format=md',
    );
    await user.click(within(details).getByRole('button', { name: 'Copy Markdown' }));
    expect(writeText).toHaveBeenCalledWith(markdown);
    expect(
      await within(details).findByRole('button', { name: 'Markdown copied' }),
    ).toBeInTheDocument();

    await user.upload(
      within(details).getByLabelText(/Upload audio or video to transcribe locally/),
      new File(['fake-wav'], 'standup.wav', { type: 'audio/wav' }),
    );
    expect(
      await within(details).findByText(/Transcript: We agreed to launch on Friday/),
    ).toBeInTheDocument();

    const board = await screen.findByRole('region', { name: 'Briefing analysis' });
    await user.click(screen.getByRole('button', { name: 'Analyze transcript' }));
    expect(await within(board).findByText(/Basic local extractor · 2 line\(s\)/)).toBeInTheDocument();
    expect(within(board).getByText('Who will own support during launch?')).toBeInTheDocument();
    expect(within(board).getByText('Decisions (1)')).toBeInTheDocument();
    expect(within(board).getByText('Open questions (1)')).toBeInTheDocument();

    await user.click(within(details).getByRole('button', { name: 'Edit briefing' }));
    expect(within(details).getByLabelText('Meeting or briefing title')).toHaveValue('Launch sync');
    expect(within(details).getByLabelText('Source label (optional)')).toHaveValue('standup');
    expect(within(details).getByLabelText('Transcript or notes')).toHaveValue(
      'We agreed to launch on Friday. Mara will send the invite list.',
    );
    await user.clear(within(details).getByLabelText('Meeting or briefing title'));
    await user.type(
      within(details).getByLabelText('Meeting or briefing title'),
      'Friday sync review',
    );
    await user.clear(within(details).getByLabelText('Source label (optional)'));
    await user.type(within(details).getByLabelText('Source label (optional)'), 'Standup notes');
    await user.click(within(details).getByRole('button', { name: 'Save briefing' }));
    expect(
      await within(board).findByRole('heading', { name: 'Friday sync review' }),
    ).toBeInTheDocument();
    expect(briefBody).toEqual({
      title: 'Friday sync review',
      source_label: 'Standup notes',
      transcript: 'We agreed to launch on Friday. Mara will send the invite list.',
    });
  });
});
