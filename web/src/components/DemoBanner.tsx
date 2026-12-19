export function DemoBanner() {
  return (
    <aside className="demo-banner" aria-label="Demo model">
      <p className="demo-banner-copy">
        <strong>Demo model</strong> — replies are simulated. Connect a local or cloud model to use
        your own.
      </p>
      <details className="demo-banner-details">
        <summary>How to connect a real model</summary>
        <p>
          Set these variables in the backend environment and restart Avatar. Your key stays in your
          environment and is never sent to the browser.
        </p>
        <ul>
          <li>
            <code>AVATAR_LLM_PROVIDER</code> — <code>openai</code> for any OpenAI-compatible
            endpoint, or <code>ollama</code> for a local model
          </li>
          <li>
            <code>AVATAR_LLM_BASE_URL</code> — for example <code>http://127.0.0.1:11434/v1</code>
          </li>
          <li>
            <code>AVATAR_LLM_MODEL</code> — for example <code>qwen2.5:7b</code>
          </li>
          <li>
            <code>AVATAR_LLM_API_KEY</code> — only for cloud providers
          </li>
        </ul>
      </details>
    </aside>
  );
}
