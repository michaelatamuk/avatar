import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { formatTime } from '../format';
import type { McpApproval, McpCallResult, McpConnector, McpToolPolicy } from '../types';

interface ConnectorsModalProps {
  onClose: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function rawPolicy(connector: McpConnector, toolName: string): McpToolPolicy {
  const policy = connector.tool_policies[toolName];
  return {
    scope: policy?.scope ?? 'write',
    approval_required: policy?.approval_required ?? true,
  };
}

function policiesWith(
  connector: McpConnector,
  toolName: string,
  change: Partial<McpToolPolicy>,
): Record<string, McpToolPolicy> {
  return {
    ...connector.tool_policies,
    [toolName]: { ...rawPolicy(connector, toolName), ...change },
  };
}

export function ConnectorsModal({ onClose }: ConnectorsModalProps) {
  const [connectors, setConnectors] = useState<McpConnector[]>([]);
  const [approvals, setApprovals] = useState<McpApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [callBusy, setCallBusy] = useState<string | null>(null);
  const [callTool, setCallTool] = useState<Record<string, string>>({});
  const [callArgs, setCallArgs] = useState<Record<string, string>>({});
  const [callResults, setCallResults] = useState<Record<string, McpCallResult>>({});

  async function load() {
    try {
      const [nextConnectors, nextApprovals] = await Promise.all([
        api.mcpConnectors(),
        api.mcpApprovals(),
      ]);
      setConnectors(nextConnectors);
      setApprovals(nextApprovals);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  function replaceConnector(updated: McpConnector) {
    setConnectors((previous) =>
      previous.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  async function createConnector(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    const cleanName = name.trim();
    const cleanUrl = url.trim();
    if (!cleanName || !cleanUrl) {
      setError('Give the connector a name and an http(s) URL.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await api.createMcpConnector({
        name: cleanName,
        url: cleanUrl,
        enabled: false,
        trusted: false,
      });
      setConnectors((previous) => [created, ...previous]);
      setName('');
      setUrl('');
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setCreating(false);
    }
  }

  async function updateConnector(
    connectorId: string,
    patch: Parameters<typeof api.updateMcpConnector>[1],
  ) {
    setBusyId(connectorId);
    setError(null);
    try {
      replaceConnector(await api.updateMcpConnector(connectorId, patch));
    } catch (updateError) {
      setError(errorMessage(updateError));
    } finally {
      setBusyId(null);
    }
  }

  async function checkConnector(connectorId: string) {
    setBusyId(connectorId);
    setError(null);
    try {
      replaceConnector(await api.checkMcpConnector(connectorId));
    } catch (checkError) {
      setError(errorMessage(checkError));
    } finally {
      setBusyId(null);
    }
  }

  async function removeConnector(connectorId: string) {
    setBusyId(connectorId);
    setError(null);
    try {
      await api.deleteMcpConnector(connectorId);
      setConnectors((previous) => previous.filter((item) => item.id !== connectorId));
      setApprovals((previous) => previous.filter((item) => item.connector_id !== connectorId));
    } catch (removeError) {
      setError(errorMessage(removeError));
    } finally {
      setBusyId(null);
    }
  }

  function toggleAllowed(connector: McpConnector, toolName: string, allowed: boolean) {
    const allowedTools = allowed
      ? Array.from(new Set([...connector.allowed_tools, toolName]))
      : connector.allowed_tools.filter((name) => name !== toolName);
    void updateConnector(connector.id, { allowed_tools: allowedTools });
  }

  async function runTool(connector: McpConnector, toolName: string) {
    if (!toolName || callBusy) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(callArgs[connector.id] ?? '{}');
    } catch {
      setError('Tool arguments must be valid JSON (for example {"q": "billing"}).');
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      setError('Tool arguments must be a JSON object.');
      return;
    }
    setCallBusy(connector.id);
    setError(null);
    try {
      const result = await api.callMcpTool(connector.id, toolName, parsed as Record<string, unknown>);
      setCallResults((previous) => ({ ...previous, [connector.id]: result }));
      if (result.status === 'approval_required') {
        setApprovals(await api.mcpApprovals());
      }
    } catch (callError) {
      setError(errorMessage(callError));
    } finally {
      setCallBusy(null);
    }
  }

  async function resolveApproval(approval: McpApproval, approved: boolean) {
    if (callBusy) return;
    setCallBusy(approval.id);
    setError(null);
    try {
      const result = await api.resolveMcpApproval(approval.id, approved);
      setApprovals((previous) => previous.filter((item) => item.id !== approval.id));
      setCallResults((previous) => ({ ...previous, [approval.connector_id]: result }));
    } catch (resolveError) {
      setError(errorMessage(resolveError));
      setApprovals(await api.mcpApprovals().catch(() => []));
    } finally {
      setCallBusy(null);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal connectors-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="connectors-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Connected tools · on this machine</p>
            <h2 id="connectors-title">MCP connectors</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Register remote MCP servers (Streamable HTTP). Connectors start <strong>disabled</strong>{' '}
          and <strong>untrusted</strong>: no tool is allow-listed until you check the server and
          tick it, and untrusted connectors (or tools marked ask approval) pause for an on-screen{' '}
          <strong>Approve</strong> / <strong>Decline</strong> card before running. Voice never
          approves.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {approvals.length > 0 && (
          <section className="mcp-approvals" aria-label="Pending MCP tool approvals">
            <span className="field-label">Pending tool approvals</span>
            {approvals.map((approval) => (
              <div key={approval.id} className="mcp-approval-card">
                <div className="mcp-approval-head">
                  <strong>{approval.summary || approval.tool_name}</strong>
                  <span className="note-meta">
                    {approval.connector_name || 'Connector'} · expires{' '}
                    {formatTime(approval.expires_at)}
                  </span>
                </div>
                <pre className="mcp-args">{JSON.stringify(approval.arguments, null, 2)}</pre>
                <div className="mcp-approval-actions">
                  <button
                    type="button"
                    className="primary-button small-button"
                    onClick={() => void resolveApproval(approval, true)}
                    disabled={callBusy !== null}
                  >
                    {callBusy === approval.id ? 'Running…' : 'Approve once'}
                  </button>
                  <button
                    type="button"
                    className="ghost-button small-button"
                    onClick={() => void resolveApproval(approval, false)}
                    disabled={callBusy !== null}
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        <form className="mcp-create-form" onSubmit={createConnector}>
          <label className="field">
            <span className="field-label">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              placeholder="Local notes server"
              disabled={creating}
            />
          </label>
          <label className="field">
            <span className="field-label">Server URL</span>
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              maxLength={500}
              placeholder="http://127.0.0.1:8765/mcp"
              disabled={creating}
            />
          </label>
          <button type="submit" className="primary-button" disabled={creating}>
            {creating ? 'Adding…' : 'Add connector'}
          </button>
        </form>

        {loading ? (
          <p className="field-hint">Loading connectors…</p>
        ) : connectors.length === 0 ? (
          <p className="field-hint">No MCP connectors yet.</p>
        ) : (
          <ul className="mcp-list">
            {connectors.map((connector) => {
              const allowedTools = connector.tools.filter((tool) => tool.allowed);
              const selectedTool =
                callTool[connector.id] ?? allowedTools[0]?.name ?? '';
              const callResult = callResults[connector.id];
              return (
                <li key={connector.id} className="mcp-card">
                  <div className="mcp-card-head">
                    <div className="mcp-card-title">
                      <strong>{connector.name}</strong>
                      <span className="note-meta mcp-url">{connector.url}</span>
                    </div>
                    <div className="mcp-badges">
                      <span className={`mcp-badge ${connector.enabled ? 'is-on' : ''}`}>
                        {connector.enabled ? 'enabled' : 'disabled'}
                      </span>
                      <span className={`mcp-badge ${connector.trusted ? 'is-on' : ''}`}>
                        {connector.trusted ? 'trusted' : 'untrusted'}
                      </span>
                      <span className={`mcp-badge mcp-status-${connector.status}`}>
                        {connector.status}
                      </span>
                    </div>
                  </div>
                  <div className="mcp-actions">
                    <button
                      type="button"
                      className="ghost-button small-button"
                      onClick={() => void checkConnector(connector.id)}
                      disabled={busyId === connector.id}
                    >
                      {busyId === connector.id ? 'Working…' : 'Check health & tools'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        void updateConnector(connector.id, { enabled: !connector.enabled })
                      }
                      disabled={busyId === connector.id}
                    >
                      {connector.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        void updateConnector(connector.id, { trusted: !connector.trusted })
                      }
                      disabled={busyId === connector.id}
                    >
                      {connector.trusted ? 'Mark untrusted' : 'Mark trusted'}
                    </button>
                    <button
                      type="button"
                      className="text-button danger-text"
                      onClick={() => void removeConnector(connector.id)}
                      disabled={busyId === connector.id}
                    >
                      Delete
                    </button>
                  </div>
                  <p className="note-meta">
                    {connector.server_name
                      ? `${connector.server_name} · protocol ${connector.protocol_version}`
                      : 'Not checked yet'}
                    {connector.last_checked_at
                      ? ` · checked ${formatTime(connector.last_checked_at)}`
                      : ''}
                  </p>
                  {connector.status === 'error' && connector.last_error && (
                    <p className="form-error" role="alert">
                      {connector.last_error}
                    </p>
                  )}
                  {connector.tools.length > 0 && (
                    <ul className="mcp-tools">
                      {connector.tools.map((tool) => {
                        const policy = rawPolicy(connector, tool.name);
                        return (
                          <li key={tool.name} className="mcp-tool">
                            <label className="mcp-tool-allow">
                              <input
                                type="checkbox"
                                checked={tool.allowed}
                                onChange={(event) =>
                                  toggleAllowed(connector, tool.name, event.target.checked)
                                }
                                disabled={busyId === connector.id}
                              />
                              <span>
                                <strong>{tool.name}</strong>
                                {tool.description ? ` — ${tool.description}` : ''}
                              </span>
                            </label>
                            <div className="mcp-tool-policy">
                              <select
                                value={policy.scope}
                                onChange={(event) =>
                                  void updateConnector(connector.id, {
                                    tool_policies: policiesWith(connector, tool.name, {
                                      scope: event.target.value as McpToolPolicy['scope'],
                                    }),
                                  })
                                }
                                disabled={busyId === connector.id}
                                aria-label={`Scope for ${tool.name}`}
                              >
                                <option value="read">read scope</option>
                                <option value="write">write scope</option>
                                <option value="external">external scope</option>
                              </select>
                              <label className="checkbox-inline mcp-approval-toggle">
                                <input
                                  type="checkbox"
                                  checked={connector.trusted ? policy.approval_required : true}
                                  onChange={(event) =>
                                    void updateConnector(connector.id, {
                                      tool_policies: policiesWith(connector, tool.name, {
                                        approval_required: event.target.checked,
                                      }),
                                    })
                                  }
                                  disabled={!connector.trusted || busyId === connector.id}
                                />
                                <span>Ask approval</span>
                              </label>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {allowedTools.length > 0 && (
                    <div className="mcp-call-box">
                      <div className="mcp-call-row">
                        <label className="field">
                          <span className="field-label">Run an allowed tool</span>
                          <select
                            value={selectedTool}
                            onChange={(event) =>
                              setCallTool((previous) => ({
                                ...previous,
                                [connector.id]: event.target.value,
                              }))
                            }
                          >
                            {allowedTools.map((tool) => (
                              <option key={tool.name} value={tool.name}>
                                {tool.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field mcp-args-field">
                          <span className="field-label">Arguments (JSON object)</span>
                          <textarea
                            rows={2}
                            value={callArgs[connector.id] ?? '{}'}
                            onChange={(event) =>
                              setCallArgs((previous) => ({
                                ...previous,
                                [connector.id]: event.target.value,
                              }))
                            }
                            spellCheck={false}
                          />
                        </label>
                        <button
                          type="button"
                          className="ghost-button small-button"
                          onClick={() => void runTool(connector, selectedTool)}
                          disabled={!selectedTool || callBusy !== null}
                        >
                          {callBusy === connector.id ? 'Calling…' : 'Run tool'}
                        </button>
                      </div>
                    </div>
                  )}
                  {callResult && (
                    <div
                      className={`mcp-call-result ${
                        callResult.status === 'failed' || callResult.is_error
                          ? 'is-error'
                          : ''
                      }`}
                      role="status"
                      aria-live="polite"
                    >
                      <span className="field-label">
                        {callResult.tool_name} · {callResult.status}
                      </span>
                      {callResult.detail && <p className="form-error">{callResult.detail}</p>}
                      {callResult.result !== undefined && callResult.result !== null && (
                        <pre className="mcp-args">
                          {JSON.stringify(callResult.result, null, 2)}
                        </pre>
                      )}
                      {callResult.status === 'approval_required' && (
                        <p className="field-hint">
                          Approval requested — confirm it in the pending approvals card above
                          before it runs.
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
