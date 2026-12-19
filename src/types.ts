export type AgentId =
  | "opencode"
  | "copilot"
  | "antigravity"
  | "claude-code"
  | "cursor";

export interface McpSettings {
  url: string;
  token: string;
}

export interface InstructionTarget {
  path: string;
  heading: string;
}

export interface AgentMcpWriter {
  path: string;
  merge: (existing: string | null, settings: McpSettings) => string;
}

export interface AgentDefinition {
  id: AgentId;
  name: string;
  instructions: InstructionTarget[];
  detect: (root: string) => boolean;
  mcp?: AgentMcpWriter;
}