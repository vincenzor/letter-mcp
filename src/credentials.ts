import { homedir } from "node:os";
import path from "node:path";
import { readFile } from "node:fs/promises";

export const DEFAULT_API_BASE = "https://api.letter.app";
export const DEFAULT_DOCS_BASE = "https://letter.app";

export type Credential = {
  apiKey: string;
  baseUrl: string;
  project?: { slug: string; name: string };
};

type StoredCredential = {
  apiKey: string;
  baseUrl?: string;
  project?: { slug: string; name: string };
};

/**
 * Resolves the Letter credential for the MCP server, in priority order:
 *   1. LETTER_API_KEY (+ LETTER_BASE_URL) from the environment.
 *   2. ~/.letter/credentials.json written by `npx @letterapp/cli`.
 *
 * Returns null when neither is present, so tools can return a friendly
 * "run `npx @letterapp/cli` first" message instead of crashing. The secret is
 * never logged or echoed back through tool results.
 */
export async function resolveCredential(): Promise<Credential | null> {
  const envKey = process.env.LETTER_API_KEY;
  if (envKey) {
    return {
      apiKey: envKey,
      baseUrl: (process.env.LETTER_BASE_URL || DEFAULT_API_BASE).replace(
        /\/$/,
        "",
      ),
    };
  }

  try {
    const file = path.join(homedir(), ".letter", "credentials.json");
    const parsed = JSON.parse(await readFile(file, "utf8")) as StoredCredential;
    if (!parsed.apiKey) return null;
    return {
      apiKey: parsed.apiKey,
      baseUrl: (parsed.baseUrl || DEFAULT_API_BASE).replace(/\/$/, ""),
      project: parsed.project,
    };
  } catch {
    return null;
  }
}

/** Docs origin for fetching the agent-setup guide. */
export function docsBase(): string {
  return (process.env.LETTER_DOCS_URL || DEFAULT_DOCS_BASE).replace(/\/$/, "");
}
