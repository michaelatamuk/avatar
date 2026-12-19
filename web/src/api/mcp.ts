import type {
  McpApproval,
  McpCallResult,
  McpConnector,
  McpToolPolicy,
} from '../types';
import { jsonBody, request } from './http';

export const mcpApi = {
  mcpConnectors: () => request<McpConnector[]>('/api/mcp/connectors'),
  createMcpConnector: (input: {
    name: string;
    url: string;
    enabled?: boolean;
    trusted?: boolean;
    allowed_tools?: string[];
    tool_policies?: Record<string, McpToolPolicy>;
  }) => request<McpConnector>('/api/mcp/connectors', { method: 'POST', ...jsonBody(input) }),
  updateMcpConnector: (
    connectorId: string,
    patch: Partial<{
      name: string;
      url: string;
      enabled: boolean;
      trusted: boolean;
      allowed_tools: string[];
      tool_policies: Record<string, McpToolPolicy>;
    }>,
  ) =>
    request<McpConnector>(`/api/mcp/connectors/${connectorId}`, {
      method: 'PATCH',
      ...jsonBody(patch),
    }),
  deleteMcpConnector: (connectorId: string) =>
    request<void>(`/api/mcp/connectors/${connectorId}`, { method: 'DELETE' }),
  checkMcpConnector: (connectorId: string) =>
    request<McpConnector>(`/api/mcp/connectors/${connectorId}/check`, { method: 'POST' }),
  callMcpTool: (connectorId: string, toolName: string, args: Record<string, unknown>) =>
    request<McpCallResult>(`/api/mcp/connectors/${connectorId}/call`, {
      method: 'POST',
      ...jsonBody({ tool_name: toolName, arguments: args }),
    }),
  mcpApprovals: () => request<McpApproval[]>('/api/mcp/approvals'),
  resolveMcpApproval: (approvalId: string, approved: boolean) =>
    request<McpCallResult>(`/api/mcp/approvals/${approvalId}/resolve`, {
      method: 'POST',
      ...jsonBody({ approved }),
    }),
};
