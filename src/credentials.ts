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

/** Workspace PAT for the Management API (templates, sequences, …). */
export type ManagementCredential = {
  pat: string;
  baseUrl: string;
  project?: { slug: string; name: string };
};

type StoredCredential = {
  apiKey: string;
  /** Workspace Personal Access Token (lt_pat_*) written by `letter login`. */
  pat?: string;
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

/**
 * Workspace PAT for Management API tools (templates). Priority:
 *   1. LETTER_PAT (+ LETTER_BASE_URL, LETTER_PROJECT) from the environment.
 *   2. `pat` in ~/.letter/credentials.json written by `letter login`.
 *
 * The project ingestion key (`LETTER_API_KEY` / `lt_live_*`) cannot call
 * these endpoints. Returns null when no PAT is present.
 */
export async function resolveManagementCredential(): Promise<ManagementCredential | null> {
  const envPat = process.env.LETTER_PAT;
  if (envPat) {
    const slug = process.env.LETTER_PROJECT;
    return {
      pat: envPat,
      baseUrl: (process.env.LETTER_BASE_URL || DEFAULT_API_BASE).replace(
        /\/$/,
        "",
      ),
      project: slug ? { slug, name: slug } : undefined,
    };
  }

  try {
    const file = path.join(homedir(), ".letter", "credentials.json");
    const parsed = JSON.parse(await readFile(file, "utf8")) as StoredCredential;
    if (!parsed.pat) return null;
    return {
      pat: parsed.pat,
      baseUrl: (parsed.baseUrl || DEFAULT_API_BASE).replace(/\/$/, ""),
      project: parsed.project,
    };
  } catch {
    return null;
  }
}

/** `--project` / tool arg > LETTER_PROJECT > the project from `letter login`. */
export function resolveProjectSlug(
  cred: ManagementCredential,
  explicit?: string,
): string | null {
  return explicit || process.env.LETTER_PROJECT || cred.project?.slug || null;
}

/** Docs origin for fetching the agent-setup / templates guides. */
export function docsBase(): string {
  return (process.env.LETTER_DOCS_URL || DEFAULT_DOCS_BASE).replace(/\/$/, "");
}
