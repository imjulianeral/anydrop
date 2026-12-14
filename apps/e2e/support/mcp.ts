import { backendUrl } from "./stack.config.ts";

interface ToolResult {
  content: { type: string; text: string }[];
  structuredContent?: unknown;
  isError?: boolean;
}

export const callTool = async (
  network: string,
  token: string,
  name: string,
  args: Record<string, unknown> = {}
): Promise<ToolResult> => {
  const response = await fetch(`${backendUrl}/mcp`, {
    body: JSON.stringify({
      id: 1,
      jsonrpc: "2.0",
      method: "tools/call",
      params: { arguments: args, name },
    }),
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
      "cf-connecting-ip": network,
      "content-type": "application/json",
      "mcp-protocol-version": "2025-11-25",
    },
    method: "POST",
  });
  const body = (await response.json()) as {
    result?: ToolResult;
    error?: { message: string };
  };
  if (!body.result) {
    throw new Error(
      `MCP ${name} failed: ${body.error?.message ?? response.status}`
    );
  }
  return body.result;
};

export const tokenFromCommand = (command: string): string => {
  const token = /Bearer (?<token>[0-9a-f]{64})/u.exec(command)?.groups?.token;
  if (!token) {
    throw new Error("The MCP command holds no bearer token");
  }
  return token;
};
