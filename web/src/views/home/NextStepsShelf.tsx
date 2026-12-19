import { Link } from 'react-router-dom';
import { usePersonas } from '../../state/PersonasProvider';

export interface NextStepsShelfProps {
  hasClip?: boolean;
}

interface NextStep {
  id: string;
  title: string;
  description: string;
  to: string;
  done?: boolean;
}

export function NextStepsShelf({ hasClip = false }: NextStepsShelfProps) {
  const { personas } = usePersonas();
  if (!hasClip) return null;

  const voiceReady = personas.some((persona) => persona.voice_ready);
  const star = personas.find((persona) => persona.name === 'My clip star') ?? personas[0] ?? null;
  const steps: NextStep[] = [
    {
      id: 'voice',
      title: 'Add your voice',
      description: 'Hear your star speak in your own voice with a consented sample.',
      to: star ? `/personas/${star.id}/look` : '/personas/new',
      done: voiceReady,
    },
    {
      id: 'talk',
      title: 'Talk & Play',
      description: 'Chat, make video replies or start a live call.',
      to: '/talk',
    },
    {
      id: 'storybook',
      title: 'Make a bedtime story',
      description: 'A parent voice reads illustrated stories with word highlighting.',
      to: '/studios/storybook',
    },
    {
      id: 'practice',
      title: 'Rehearse a real conversation',
      description: 'Job interview or hard talk — get specific feedback and a plan.',
      to: '/practice',
    },
    {
      id: 'ask',
      title: 'Ask your own documents',
      description: 'Grounded answers with clickable sources and suggested questions.',
      to: '/ask',
    },
    {
      id: 'memoir',
      title: 'Record a memory',
      description: 'Keep a chapter in your own voice, add photos and share it with family.',
      to: '/studios/memoir',
    },
    {
      id: 'docent',
      title: 'Set up a venue docent',
      description: 'Curator-approved answers, QR poster and a visitor kiosk.',
      to: '/studios/docent',
    },
    {
      id: 'care',
      title: 'Run a care session',
      description: 'Staff-facilitated reminiscence with a handoff card and camera off.',
      to: '/studios/care',
    },
    {
      id: 'another-clip',
      title: 'Make another clip',
      description: 'Turn another photo and line into a talking clip.',
      to: '/present/quick',
    },
    {
      id: 'settings',
      title: 'Tune models, privacy and Labs',
      description: 'Models, data, compliance, MCP connectors and more in one place.',
      to: '/settings',
    },
  ];
  const suggestedId = steps.find((step) => !step.done)?.id ?? 'talk';

  return (
    <section className="next-steps-shelf" aria-label="Try next">
      <p className="eyebrow">Try next</p>
      <ol className="next-steps-list">
        {steps.map((step, index) => (
          <li
            key={step.id}
            className={`next-step-card ${step.id === suggestedId ? 'is-suggested' : ''} ${
              step.done ? 'is-done' : ''
            }`.trim()}
            title={step.description}
          >
            <Link to={step.to} className="next-step-link">
              <span className="next-step-number" aria-hidden="true">
                {step.done ? '✓' : index + 1}
              </span>
              <strong>{step.title}</strong>
              {step.id === suggestedId && <em className="next-step-badge">Suggested next</em>}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
