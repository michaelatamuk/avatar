export type WelcomePath = 'practice' | 'present' | 'ask' | 'explore';

interface WelcomePanelProps {
  onChoose: (path: WelcomePath) => void;
  onSkip: () => void;
  disabled?: boolean;
}

const PATHS: {
  id: WelcomePath;
  eyebrow: string;
  title: string;
  description: string;
  action: string;
}[] = [
  {
    id: 'practice',
    eyebrow: 'Practice',
    title: 'Get ready for a real conversation',
    description: 'A short practice with Vera, then specific feedback you can use.',
    action: 'Start a practice',
  },
  {
    id: 'present',
    eyebrow: 'Present',
    title: 'Make a talking-head clip',
    description: 'Turn a script into a labelled video with captions.',
    action: 'Create a clip',
  },
  {
    id: 'ask',
    eyebrow: 'Ask',
    title: 'Ask your own documents',
    description: 'Grounded answers with sources from files you add.',
    action: 'Ask a question',
  },
  {
    id: 'explore',
    eyebrow: 'Talk',
    title: 'Just explore',
    description: 'Start a text chat with Nova. No microphone or camera needed.',
    action: 'Start chatting',
  },
];

export function WelcomePanel({ onChoose, onSkip, disabled = false }: WelcomePanelProps) {
  return (
    <section className="welcome-panel" aria-labelledby="welcome-title">
      <p className="eyebrow">Welcome</p>
      <h2 id="welcome-title">What should your persona help you do first?</h2>
      <p className="welcome-intro">
        Pick one to start. You can try the others anytime — nothing is locked in.
      </p>
      <div className="welcome-grid">
        {PATHS.map((path) => (
          <button
            key={path.id}
            type="button"
            className="welcome-card"
            onClick={() => onChoose(path.id)}
            disabled={disabled}
          >
            <span className="welcome-card-eyebrow">{path.eyebrow}</span>
            <strong className="welcome-card-title">{path.title}</strong>
            <span className="welcome-card-desc">{path.description}</span>
            <span className="welcome-card-action">{path.action} →</span>
          </button>
        ))}
      </div>
      <p className="welcome-trust">
        Runs on your machine. You approve every action. AI-generated outputs are always labelled.
      </p>
      <details className="welcome-data">
        <summary>How your data works</summary>
        <p>
          Conversations, memories, files and renders stay on this machine unless you configure a
          cloud model or an external service. Nothing is shared unless you choose to share it, and
          the microphone is optional — text works everywhere.
        </p>
      </details>
      <button type="button" className="text-button welcome-skip" onClick={onSkip} disabled={disabled}>
        Skip for now
      </button>
    </section>
  );
}
