export interface McpTarget {
  url: string;
  token: string;
}

export interface McpCheck {
  ok: boolean;
  message: string;
  suites?: number;
}

type FetchLike = typeof fetch;

export function normalizeMcpUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/mcp") ? trimmed : `${trimmed}/mcp`;
}

function httpMessage(status: number): string {
  if (status === 401) return "authentication failed (check the MCP token)";
  if (status === 403) return "access denied for this token";
  if (status === 404) {
    return "endpoint not found (check the MCP URL, it must end in /mcp)";
  }
  if (status === 405) return "endpoint rejected the method; use the /mcp path";
  return `server returned HTTP ${status}`;
}

function parseBody(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return JSON.parse(trimmed);
  }
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"));
  const last = dataLines.at(-1);
  if (last === undefined) {
    throw new Error("empty response");
  }
  return JSON.parse(last.slice("data:".length).trim());
}

function rpcError(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const error = (payload as { error?: unknown }).error;
  if (!error) {
    return null;
  }
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") {
      return message;
    }
  }
  return "server returned an error";
}

async function postJson(
  fetchImpl: FetchLike,
  url: string,
  token: string,
  body: unknown,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
    signal,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(httpMessage(response.status));
  }
  return parseBody(text);
}

function countSuites(payload: unknown): number | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const result = (payload as { result?: unknown }).result;
  if (typeof result !== "object" || result === null) {
    return null;
  }
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) {
    return null;
  }
  for (const item of content) {
    if (
      typeof item !== "object" ||
      item === null ||
      typeof (item as { text?: unknown }).text !== "string"
    ) {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse((item as { text: string }).text);
      if (Array.isArray(parsed)) {
        return parsed.length;
      }
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        Array.isArray((parsed as { suites?: unknown }).suites)
      ) {
        return (parsed as { suites: unknown[] }).suites.length;
      }
    } catch {
      continue;
    }
  }
  return null;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return "timed out while connecting";
    }
    return error.message.replace(/Bearer\s+\S+/g, "Bearer ***");
  }
  return "unknown error";
}

export async function checkMcp(
  target: McpTarget,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 8000,
): Promise<McpCheck> {
  const url = normalizeMcpUrl(target.url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const init = await postJson(
      fetchImpl,
      url,
      target.token,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "nyawit-init", version: "0.1.0" },
        },
      },
      controller.signal,
    );
    const initError = rpcError(init);
    if (initError !== null) {
      return { ok: false, message: initError };
    }

    const suites = await postJson(
      fetchImpl,
      url,
      target.token,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "list_suites", arguments: {} },
      },
      controller.signal,
    );
    const suitesError = rpcError(suites);
    if (suitesError !== null) {
      return { ok: false, message: suitesError };
    }

    const count = countSuites(suites);
    if (count === null) {
      return { ok: true, message: "connected" };
    }
    return {
      ok: true,
      message: `connected (${count} suite${count === 1 ? "" : "s"})`,
      suites: count,
    };
  } catch (error) {
    return { ok: false, message: describeError(error) };
  } finally {
    clearTimeout(timer);
  }
}
export type RejectedContractNote = {
  label: string;
  subject: string;
  comment: string | null;
};

export type ContractCoverage = {
  ok: boolean;
  message: string;
  tools: string[];
  missingContracts: string[];
  rejectedContracts: RejectedContractNote[];
};

function parseContentJson(payload: unknown): unknown {
  if (typeof payload !== "object" || payload === null) return null;
  const result = (payload as { result?: unknown }).result;
  if (typeof result !== "object" || result === null) return null;
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return null;
  for (const item of content) {
    if (
      typeof item !== "object" ||
      item === null ||
      typeof (item as { text?: unknown }).text !== "string"
    ) {
      continue;
    }
    try {
      return JSON.parse((item as { text: string }).text) as unknown;
    } catch {
      continue;
    }
  }
  return null;
}

function arrayFrom(payload: unknown, key: string): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  if (typeof payload === "object" && payload !== null) {
    const value = (payload as Record<string, unknown>)[key];
    if (Array.isArray(value)) return value;
  }
  return null;
}

export async function checkMcpContracts(
  target: McpTarget,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 8000,
): Promise<ContractCoverage> {
  const url = normalizeMcpUrl(target.url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await postJson(
      fetchImpl,
      url,
      target.token,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "nyawit-init", version: "0.1.0" },
        },
      },
      controller.signal,
    );
    const toolsPayload = await postJson(
      fetchImpl,
      url,
      target.token,
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      controller.signal,
    );
    const toolsResult = (toolsPayload as { result?: { tools?: unknown } }).result;
    const tools = Array.isArray(toolsResult?.tools)
      ? toolsResult.tools
          .filter(
            (entry): entry is { name: string } =>
              typeof entry === "object" &&
              entry !== null &&
              typeof (entry as { name?: unknown }).name === "string",
          )
          .map((entry) => entry.name)
      : [];
    const specsPayload = await postJson(
      fetchImpl,
      url,
      target.token,
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_specs", arguments: {} } },
      controller.signal,
    );
    const contractsPayload = await postJson(
      fetchImpl,
      url,
      target.token,
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "list_contracts", arguments: {} } },
      controller.signal,
    );
    const specs = arrayFrom(parseContentJson(specsPayload), "specs") ?? [];
    const contracts = arrayFrom(parseContentJson(contractsPayload), "contracts") ?? [];
    const approved = new Set<string>();
    const approvedUiUsages = new Set<string>();
    const rejected = new Map<string, { comment: string | null }>();
    const rejectedUiUsages = new Map<string, { comment: string | null }>();
    for (const contract of contracts) {
      if (typeof contract !== "object" || contract === null) continue;
      const record = contract as Record<string, unknown>;
      const subject = typeof record.subject === "string" ? record.subject : null;
      if (!subject) continue;
      const usageKeys = Array.isArray(record.usages)
        ? record.usages.flatMap((usage) => {
            if (typeof usage !== "object" || usage === null) return [];
            const entry = usage as Record<string, unknown>;
            return typeof entry.specId === "string" && typeof entry.route === "string"
              ? [`${entry.specId}:${entry.route}`]
              : [];
          })
        : [];
      if (record.status === "approved") {
        approved.add(subject);
        for (const key of usageKeys) {
          approvedUiUsages.add(key);
        }
        continue;
      }
      const signoff =
        typeof record.latestSignoff === "object" && record.latestSignoff !== null
          ? (record.latestSignoff as Record<string, unknown>)
          : null;
      if (record.status === "rejected" || signoff?.decision === "rejected") {
        const note = {
          comment:
            typeof signoff?.comment === "string" && signoff.comment.length > 0
              ? signoff.comment
              : null,
        };
        if (!rejected.has(subject)) {
          rejected.set(subject, note);
        }
        for (const key of usageKeys) {
          if (!rejectedUiUsages.has(key)) {
            rejectedUiUsages.set(key, note);
          }
        }
      }
    }
    const missingContracts: string[] = [];
    const rejectedContracts: RejectedContractNote[] = [];
    for (const spec of specs) {
      if (typeof spec !== "object" || spec === null) continue;
      const record = spec as Record<string, unknown>;
      if (typeof record.id !== "string") continue;
      const metadata =
        typeof record.metadata === "object" && record.metadata !== null
          ? (record.metadata as Record<string, unknown>)
          : {};
      const builder = metadata.builder;
      let subject: string | null = null;
      let uiUsage: string | null = null;
      if (builder === "ui-scenario") {
        const route = typeof metadata.route === "string" ? metadata.route : "index.html";
        subject = `spec:${record.id}:${route}`;
        uiUsage = `${record.id}:${route}`;
      } else if (builder === "api" || builder === "graphql") {
        const operation = metadata.operation;
        if (typeof operation === "string") {
          subject = operation.startsWith("op:")
            ? operation
            : `op:${operation}`;
        }
      }
      const hasApproved =
        subject !== null &&
        (approved.has(subject) || (uiUsage !== null && approvedUiUsages.has(uiUsage)));
      if (subject && !hasApproved) {
        const label = `${record.name ?? record.id} (${subject})`;
        missingContracts.push(label);
        const note =
          (uiUsage !== null ? rejectedUiUsages.get(uiUsage) : undefined) ??
          rejected.get(subject);
        if (note) {
          rejectedContracts.push({ label, subject, comment: note.comment });
        }
      }
    }
    return {
      ok: true,
      message: `contract tools ${tools.filter((name) => name.includes("contract")).join(", ") || "missing"}`,
      tools,
      missingContracts,
      rejectedContracts,
    };
  } catch (error) {
    return {
      ok: false,
      message: describeError(error),
      tools: [],
      missingContracts: [],
      rejectedContracts: [],
    };
  } finally {
    clearTimeout(timer);
  }
}
