/* Avatar embed widget — <avatar-stage token="..." base-url="..." standalone></avatar-stage>
 * Self-contained custom element (Shadow DOM, no dependencies). Text chat only; the widget never
 * receives prompts, keys or memory. API base defaults to the origin that served this script.
 */
(() => {
  if (customElements.get('avatar-stage')) return;

  const SCRIPT = document.currentScript;
  const DEFAULT_BASE = (() => {
    try {
      if (SCRIPT && SCRIPT.src) return new URL(SCRIPT.src).origin;
    } catch (error) {
      /* ignore */
    }
    return window.location.origin;
  })();

  const CSS = `
    :host { all: initial; font-family: 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #f5f0e8; }
    * { box-sizing: border-box; }
    .launcher {
      position: fixed; right: 20px; bottom: 20px; z-index: 2147483000;
      width: 56px; height: 56px; border-radius: 50%; border: 1px solid rgba(255, 93, 143, 0.55);
      background: linear-gradient(140deg, #ff83a8, #ff5d8f); color: #1a0910;
      font-size: 22px; font-weight: 800; cursor: pointer;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45), 0 0 0 6px rgba(255, 93, 143, 0.12);
    }
    .launcher:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid #8fe3c8; outline-offset: 2px; }
    .panel {
      position: fixed; right: 20px; bottom: 88px; z-index: 2147483000;
      width: min(360px, calc(100vw - 24px)); height: min(520px, calc(100vh - 112px));
      display: flex; flex-direction: column; overflow: hidden;
      border-radius: 20px; border: 1px solid #2c2738; background: #0c0b10;
      box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
    }
    :host([standalone]) .panel {
      position: static; width: 100%; height: 100%; min-height: 420px; border-radius: 22px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
    }
    :host([standalone]) .launcher { display: none; }
    .head { display: flex; align-items: center; gap: 10px; padding: 13px 14px; border-bottom: 1px solid #2c2738; background: #14121b; }
    .avatar { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; flex: none;
      background: rgba(255, 93, 143, 0.16); color: #ff83a8; font-weight: 800; font-size: 15px; }
    .head-copy { min-width: 0; flex: 1; }
    .title { font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .subtitle { font-size: 10.5px; color: #92899d; font-family: 'Cascadia Code', Consolas, monospace; }
    .close { border: 0; background: transparent; color: #b3aabd; font-size: 16px; cursor: pointer; padding: 6px; border-radius: 8px; }
    .close:hover { color: #f5f0e8; background: rgba(255,255,255,0.06); }
    .messages { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 9px; }
    .msg { max-width: 86%; padding: 9px 11px; border-radius: 14px; font-size: 13px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
    .msg.assistant { align-self: flex-start; background: #1b1825; border: 1px solid #2c2738; border-bottom-left-radius: 5px; }
    .msg.user { align-self: flex-end; background: rgba(255, 93, 143, 0.16); border: 1px solid rgba(255, 93, 143, 0.3); border-bottom-right-radius: 5px; }
    .msg.typing { color: #92899d; font-style: italic; }
    .ability-card { align-self: stretch; padding: 10px 11px; border-radius: 13px; border: 1px solid rgba(245, 194, 107, 0.45);
      background: rgba(245, 194, 107, 0.1); display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
    .ability-card p { margin: 0; line-height: 1.4; }
    .ability-card code { font-family: 'Cascadia Code', Consolas, monospace; font-size: 10px; color: #f5c26b; }
    .ability-actions { display: flex; gap: 7px; }
    .ability-actions button { padding: 5px 10px; border-radius: 8px; font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; }
    .ability-allow { border: 0; background: linear-gradient(140deg, #ff83a8, #ff5d8f); color: #1a0910; }
    .ability-deny { border: 1px solid #443c58; background: transparent; color: #b3aabd; }
    .ability-status { align-self: flex-start; padding: 5px 9px; border-radius: 9px; font-size: 10.5px;
      border: 1px solid rgba(143, 227, 200, 0.3); background: rgba(143, 227, 200, 0.08); color: #8fe3c8; }
    .ability-status.is-error { border-color: rgba(255, 139, 134, 0.4); background: rgba(255, 139, 134, 0.1); color: #ffd7d4; }
    .speak { margin-top: 6px; padding: 3px 8px; border-radius: 8px; border: 1px solid rgba(143, 227, 200, 0.3);
      background: rgba(143, 227, 200, 0.08); color: #8fe3c8; font: inherit; font-size: 10.5px; cursor: pointer; display: inline-block; }
    .speak:hover { border-color: #8fe3c8; color: #f5f0e8; }
    .error { margin: 0 14px 8px; padding: 7px 10px; border-radius: 10px; font-size: 12px;
      border: 1px solid rgba(255, 139, 134, 0.4); background: rgba(255, 139, 134, 0.1); color: #ffd7d4; }
    .composer { display: flex; align-items: flex-end; gap: 8px; margin: 0 12px 8px; padding: 7px 7px 7px 12px;
      border-radius: 14px; border: 1px solid #443c58; background: #1b1825; }
    .composer:focus-within { border-color: #ff5d8f; }
    .composer input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: #f5f0e8; font-size: 13.5px; padding: 5px 0; }
    .composer input::placeholder { color: #92899d; }
    .send { width: 34px; height: 34px; flex: none; border-radius: 10px; border: 0; cursor: pointer; font-weight: 800; font-size: 16px;
      background: linear-gradient(140deg, #ff83a8, #ff5d8f); color: #1a0910; }
    .send:disabled { opacity: 0.5; cursor: not-allowed; }
    .foot { display: flex; justify-content: space-between; gap: 8px; padding: 0 14px 11px; font-size: 10px; color: #92899d; font-family: 'Cascadia Code', Consolas, monospace; }
    @media (max-width: 520px) { .panel { right: 12px; bottom: 84px; } .launcher { right: 14px; bottom: 14px; } }
  `;

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  class AvatarStage extends HTMLElement {
    static get observedAttributes() {
      return ['token', 'base-url'];
    }

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._state = { open: false, config: null, messages: [], sessionId: null, busy: false, error: '', loading: true };
      this._base = (this.getAttribute('base-url') || DEFAULT_BASE || window.location.origin || '').replace(/\/$/, '');
      this._audio = null;
      this._audioUrl = null;
      this._speakText = null;
      this._abilityHandlers = new Map();
      this._abilityPrompt = null;
      this._abilityStatus = null;
    }

    registerAbility(name, handler) {
      if (typeof name === 'string' && name && typeof handler === 'function') {
        this._abilityHandlers.set(name, handler);
      }
      return this;
    }

    unregisterAbility(name) {
      this._abilityHandlers.delete(name);
      return this;
    }

    _abilityCardHtml() {
      const prompt = this._abilityPrompt;
      if (!prompt) return '';
      const ability = prompt.ability;
      return `<div class="ability-card" role="group" aria-label="Page action approval">
        <p><strong>Allow this page action?</strong></p>
        <p>${escapeHtml(ability.description)} <code>${escapeHtml(ability.name)}</code></p>
        <div class="ability-actions">
          <button class="ability-allow" type="button">Allow once</button>
          <button class="ability-deny" type="button">Decline</button>
        </div>
      </div>`;
    }

    _handleAbilityCall(call) {
      if (!call || !call.name || !this._state.config) return;
      const abilities = Array.isArray(this._state.config.abilities) ? this._state.config.abilities : [];
      const ability = abilities.find((item) => item.name === call.name);
      if (!ability) return;
      const handler = this._abilityHandlers.get(call.name);
      if (!handler) {
        this._emit('avatar:ability', {
          name: call.name,
          arguments: call.arguments || {},
          executed: false,
          reason: 'no-handler',
        });
        return;
      }
      if (ability.approval_required !== false) {
        this._abilityPrompt = { call, ability, handler };
        this._render();
        return;
      }
      void this._executeAbility({ call, ability, handler });
    }

    async _executeAbility(prompt) {
      this._abilityPrompt = null;
      const { call, ability, handler } = prompt;
      try {
        const result = await Promise.resolve(handler(call.arguments || {}));
        this._abilityStatus = { ok: true, text: `Page action ran: ${ability.description}` };
        this._emit('avatar:ability', {
          name: call.name,
          arguments: call.arguments || {},
          approved: true,
          executed: true,
          ok: true,
          result,
        });
      } catch (error) {
        const message = error && error.message ? error.message : 'error';
        this._abilityStatus = { ok: false, text: `Page action failed: ${message}` };
        this._emit('avatar:ability', {
          name: call.name,
          arguments: call.arguments || {},
          approved: true,
          executed: true,
          ok: false,
          error: message,
        });
      }
      this._render();
    }

    _declineAbility() {
      const prompt = this._abilityPrompt;
      this._abilityPrompt = null;
      if (prompt) {
        this._emit('avatar:ability', {
          name: prompt.call.name,
          arguments: prompt.call.arguments || {},
          approved: false,
          executed: false,
        });
      }
      this._render();
    }

    _apiBase() {
      return (this._base || this.getAttribute('base-url') || DEFAULT_BASE || window.location.origin || '').replace(/\/$/, '');
    }

    connectedCallback() {
      this._standalone = this.hasAttribute('standalone');
      this._base = (this.getAttribute('base-url') || DEFAULT_BASE || window.location.origin || '').replace(/\/$/, '');
      if (this._standalone) this._state.open = true;
      this._loadSession();
      this._render();
      this._loadConfig();
    }

    attributeChangedCallback(name, oldValue, newValue) {
      if (oldValue === newValue || !this.isConnected) return;
      if (name === 'base-url') this._base = (newValue || DEFAULT_BASE || window.location.origin || '').replace(/\/$/, '');
      if (name === 'token') {
        this._state.sessionId = null;
        this._state.messages = [];
        this._state.config = null;
        this._loadSession();
        this._loadConfig();
      }
      this._render();
    }

    _sessionKey() {
      return `avatar_embed_${this.getAttribute('token') || 'default'}`;
    }

    _loadSession() {
      try {
        this._state.sessionId = window.sessionStorage.getItem(this._sessionKey());
      } catch (error) {
        this._state.sessionId = null;
      }
    }

    _saveSession(id) {
      this._state.sessionId = id;
      try {
        window.sessionStorage.setItem(this._sessionKey(), id);
      } catch (error) {
        /* storage can be disabled */
      }
    }

    _emit(name, detail) {
      this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
    }

    async _loadConfig() {
      const token = this.getAttribute('token');
      if (!token) {
        this._state.loading = false;
        this._state.error = 'Missing channel token.';
        this._render();
        return;
      }
      try {
        const response = await fetch(`${this._apiBase()}/api/embed/${encodeURIComponent(token)}/config`);
        if (!response.ok) throw new Error(response.status === 404 ? 'This chat is not available.' : `Request failed (${response.status})`);
        this._state.config = await response.json();
        this._state.loading = false;
        this._state.error = '';
        this._render();
        this._emit('avatar:ready', { config: this._state.config });
      } catch (error) {
        this._state.loading = false;
        this._state.error = error && error.message ? error.message : 'Could not load this chat.';
        this._render();
        this._emit('avatar:error', { message: this._state.error });
      }
    }

    _messageHtml(message, index, canSpeak) {
      const speak =
        message.role !== 'user' && canSpeak
          ? `<button class="speak" type="button" data-index="${index}" aria-label="Read this reply aloud">▶ Speak</button>`
          : '';
      return `<div class="msg ${message.role === 'user' ? 'user' : 'assistant'}">${escapeHtml(message.text)}${speak}</div>`;
    }

    _stopAudio() {
      if (this._audio) {
        this._audio.onended = null;
        this._audio.onerror = null;
        this._audio.pause();
        this._audio = null;
      }
      if (this._audioUrl) {
        URL.revokeObjectURL(this._audioUrl);
        this._audioUrl = null;
      }
      this._speakText = null;
      if (this.shadowRoot) {
        this.shadowRoot.querySelectorAll('.speak').forEach((button) => {
          button.textContent = '▶ Speak';
        });
      }
    }

    async _speak(text, button) {
      const token = this.getAttribute('token');
      if (!token) return;
      if (this._audio && this._speakText === text) {
        this._stopAudio();
        return;
      }
      this._stopAudio();
      this._speakText = text;
      button.textContent = '…';
      try {
        const response = await fetch(`${this._apiBase()}/api/embed/${encodeURIComponent(token)}/speech`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (!response.ok) {
          let detail = `Request failed (${response.status})`;
          try {
            const data = await response.json();
            if (data && data.detail) detail = data.detail;
          } catch (error) {
            /* keep generic detail */
          }
          throw new Error(detail);
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        this._audioUrl = url;
        const audio = new Audio(url);
        this._audio = audio;
        const finish = () => {
          if (this._audio === audio) this._stopAudio();
        };
        audio.onended = finish;
        audio.onerror = finish;
        button.textContent = '■ Stop';
        await audio.play();
      } catch (error) {
        this._stopAudio();
        this._state.error = error && error.message ? error.message : 'Could not play audio.';
        this._emit('avatar:error', { message: this._state.error });
        this._render();
      }
    }

    _render() {
      const state = this._state;
      const config = state.config;
      const personaName = config ? config.persona.name : 'Avatar';
      const title = config ? (this.getAttribute('title') || config.channel.title) : 'Loading…';
      const welcome = config ? config.channel.welcome : '';
      const messages = state.messages.length
        ? state.messages
        : welcome
          ? [{ role: 'assistant', text: welcome }]
          : [];
      const canSpeak = Boolean(config && config.features && config.features.voice);
      const body = messages
        .map((message, index) => this._messageHtml(message, index, canSpeak))
        .join('');
      const typing = state.busy ? '<div class="msg assistant typing">Thinking…</div>' : '';
      const root = this.shadowRoot;
      const existing = root.querySelector('.launcher, .panel');
      const hadFocus = root.activeElement && root.activeElement.classList && root.activeElement.classList.contains('input');
      root.innerHTML = `<style>${CSS}</style>
        ${this._standalone || state.open ? '' : `<button class="launcher" type="button" aria-label="Open chat with ${escapeHtml(personaName)}">${escapeHtml((personaName || 'A').slice(0, 1).toUpperCase())}</button>`}
        <section class="panel" role="dialog" aria-modal="false" aria-label="${escapeHtml(title)}" ${this._standalone || state.open ? '' : 'hidden'}>
          <header class="head">
            <span class="avatar" aria-hidden="true">${escapeHtml((personaName || 'A').slice(0, 1).toUpperCase())}</span>
            <div class="head-copy">
              <div class="title">${escapeHtml(title)}</div>
              <div class="subtitle">${escapeHtml(config ? config.persona.tagline || 'AI chat' : '')}</div>
            </div>
            ${this._standalone ? '' : '<button class="close" type="button" aria-label="Close chat">✕</button>'}
          </header>
          <div class="messages" role="log" aria-live="polite" aria-label="Chat messages">
            ${state.loading ? '<div class="msg assistant typing">Loading…</div>' : body + typing}
            ${this._abilityCardHtml()}
            ${this._abilityStatus ? `<div class="ability-status ${this._abilityStatus.ok ? '' : 'is-error'}">${escapeHtml(this._abilityStatus.text)}</div>` : ''}
          </div>
          ${state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : ''}
          <form class="composer">
            <input class="input" type="text" maxlength="4000" placeholder="${config ? `Message ${escapeHtml(personaName)}…` : 'Unavailable'}" aria-label="Message" ${config ? '' : 'disabled'} />
            <button class="send" type="submit" aria-label="Send message" ${config ? '' : 'disabled'}>↑</button>
          </form>
          <footer class="foot"><span>${escapeHtml(config ? config.label : 'AI-generated content')}</span><span>${escapeHtml(config ? config.powered_by : 'Avatar')}</span></footer>
        </section>`;

      const launcher = root.querySelector('.launcher');
      if (launcher) launcher.addEventListener('click', () => this.open());
      const close = root.querySelector('.close');
      if (close) close.addEventListener('click', () => this.close());
      const form = root.querySelector('.composer');
      const input = root.querySelector('.input');
      if (input) {
        input.value = this._pendingText || '';
        input.addEventListener('input', () => { this._pendingText = input.value; });
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            form.requestSubmit();
          }
        });
      }
      if (form) {
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          const value = input ? input.value.trim() : '';
          if (!value || state.busy) return;
          this._pendingText = '';
          if (input) input.value = '';
          this.ask(value);
        });
      }
      root.querySelectorAll('.speak').forEach((button) => {
        button.addEventListener('click', () => {
          const index = Number(button.getAttribute('data-index'));
          const message = messages[index];
          if (message) this._speak(message.text, button);
        });
      });
      const allowButton = root.querySelector('.ability-allow');
      if (allowButton) {
        allowButton.addEventListener('click', () => {
          if (this._abilityPrompt) void this._executeAbility(this._abilityPrompt);
        });
      }
      const denyButton = root.querySelector('.ability-deny');
      if (denyButton) denyButton.addEventListener('click', () => this._declineAbility());
      const list = root.querySelector('.messages');
      if (list) list.scrollTop = list.scrollHeight;
      if (hadFocus && input && !this._standalone) input.focus();
      if (existing && state.open && !this._standalone && input) input.focus();
    }

    open() {
      this._state.open = true;
      this._render();
      this._emit('avatar:open', {});
    }

    close() {
      this._stopAudio();
      this._state.open = false;
      this._render();
      this._emit('avatar:close', {});
    }

    reset() {
      this._stopAudio();
      try {
        window.sessionStorage.removeItem(this._sessionKey());
      } catch (error) {
        /* ignore */
      }
      this._state.sessionId = null;
      this._state.messages = [];
      this._state.error = '';
      this._abilityPrompt = null;
      this._abilityStatus = null;
      this._render();
    }

    async ask(text) {
      const token = this.getAttribute('token');
      const message = String(text || '').trim();
      if (!token || !message || this._state.busy) return null;
      if (!this._state.config) return null;
      this._stopAudio();
      this._abilityPrompt = null;
      this._abilityStatus = null;
      this._state.messages.push({ role: 'user', text: message });
      this._state.busy = true;
      this._state.error = '';
      this._emit('avatar:state', { state: 'thinking' });
      this._render();
      try {
        const response = await fetch(`${this._apiBase()}/api/embed/${encodeURIComponent(token)}/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, session_id: this._state.sessionId || null }),
        });
        let payload = null;
        try {
          payload = await response.json();
        } catch (error) {
          payload = null;
        }
        if (!response.ok) {
          if (response.status === 404 && this._state.sessionId) {
            this._state.sessionId = null;
            this._saveSession(null);
          }
          throw new Error((payload && payload.detail) || `Request failed (${response.status})`);
        }
        this._saveSession(payload.session_id);
        this._state.messages.push({ role: 'assistant', text: payload.reply });
        this._state.busy = false;
        this._render();
        this._handleAbilityCall(payload.ability_call);
        this._emit('avatar:state', { state: 'ready' });
        this._emit('avatar:reply', {
          reply: payload.reply,
          sessionId: payload.session_id,
          abilityCall: payload.ability_call || null,
        });
        return payload.reply;
      } catch (error) {
        this._state.busy = false;
        this._state.error = error && error.message ? error.message : 'Something went wrong. Please try again.';
        this._render();
        this._emit('avatar:error', { message: this._state.error });
        this._emit('avatar:state', { state: 'error' });
        return null;
      }
    }
  }

  customElements.define('avatar-stage', AvatarStage);
})();
