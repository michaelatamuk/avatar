import { Link } from 'react-router-dom';
import { Button } from '../ui/primitives';
import { useCapabilities } from '../state/CapabilitiesProvider';
import { usePersonas } from '../state/PersonasProvider';

export function SetupChecklist() {
  const { mock, voiceReady, rendererAvailable, refresh, loading } = useCapabilities();
  const { personas, activePersona } = usePersonas();
  const hasPhoto = personas.some((persona) => Boolean(persona.photo_url));
  const items = [
    !mock
      ? null
      : {
          id: 'model',
          label: 'Connect a real model',
          description: 'Get answers from your own AI instead of the built-in demo.',
          to: '/settings/models',
          action: 'Models & device',
        },
    voiceReady
      ? null
      : {
          id: 'voice',
          label: 'Add the voice helper',
          description: 'Hear your persona speak replies aloud.',
          to: '/settings/models',
          action: 'Models & device',
        },
    hasPhoto || !activePersona
      ? null
      : {
          id: 'photo',
          label: 'Add a face photo',
          description: 'Put your persona on camera for video replies and clips.',
          to: `/personas/${activePersona.id}/look`,
          action: 'Open Look & voice',
        },
    rendererAvailable
      ? null
      : {
          id: 'renderer',
          label: 'Set up the video renderer',
          description: 'Turn scripts into talking-head clips when you want video.',
          to: '/settings/models',
          action: 'Models & device',
        },
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  if (items.length === 0) return null;
  return (
    <details className="ui-setup-checklist" open>
      <summary>Finish setting up your studio · {items.length} left</summary>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <div>
              <strong>{item.label}</strong>
              <span>{item.description}</span>
            </div>
            <Link className="text-button" to={item.to}>
              {item.action}
            </Link>
          </li>
        ))}
      </ul>
      <div className="setup-checklist-actions">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void refresh()}
          disabled={loading}
        >
          {loading ? 'Checking...' : 'Check again'}
        </Button>
        <a
          className="text-button"
          href="/docs/guides/README.md"
          target="_blank"
          rel="noreferrer"
        >
          Setup guide
        </a>
      </div>
    </details>
  );
}
