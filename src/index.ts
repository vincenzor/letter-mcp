declare const PKG_VERSION: string;
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  type Credential,
  docsBase,
  resolveCredential,
} from "./credentials.js";

const VERSION = PKG_VERSION;
const USER_AGENT = "@letterapp/mcp";

type TextResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function text(t: string, isError = false): TextResult {
  return { content: [{ type: "text", text: t }], isError };
}

const NOT_CONNECTED = text(
  "No Letter credential found. Run `npx @letterapp/cli` in your project to log in (it writes ~/.letter/credentials.json), or set LETTER_API_KEY in the environment. The key is provisioned via a browser confirmation - never paste it into chat.",
  true,
);

async function api(
  cred: Credential,
  method: "GET" | "POST",
  pathname: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const res = await fetch(`${cred.baseUrl}${pathname}`, {
    method,
    headers: {
      authorization: `Bearer ${cred.apiKey}`,
      "content-type": "application/json",
      "user-agent": USER_AGENT,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json };
}

async function main(): Promise<void> {
  const server = new McpServer({ name: "letter", version: VERSION });

  // setup_guide: hand the agent the full, current integration steps.
  server.tool(
    "setup_guide",
    "Get Letter's step-by-step integration guide (install, authenticate, instrument identify/track). Returns markdown an agent can follow.",
    {},
    async () => {
      try {
        const res = await fetch(`${docsBase()}/docs/agent-setup/raw`, {
          headers: { "user-agent": USER_AGENT },
        });
        if (res.ok) return text(await res.text());
      } catch {
        // fall through to the built-in summary
      }
      return text(
        [
          "# Letter setup",
          "1. Run `npx @letterapp/cli` in the project root to authenticate (browser confirm) and install @letterapp/node. It writes LETTER_API_KEY to .env.local.",
          "2. Create a server-side client: `new Letter({ apiKey: process.env.LETTER_API_KEY! })`.",
          "3. Call `letter.identify({ userId, email, traits })` where users sign up/log in.",
          "4. Call `letter.track({ userId, event })` on 2-3 key actions.",
          "5. Verify with the `check_connection` tool.",
          "Full docs: https://letter.app/docs/agent-setup",
        ].join("\n"),
      );
    },
  );

  // check_connection: confirm the project has received data.
  server.tool(
    "check_connection",
    "Check whether the connected Letter project has received any contacts or events yet. Use to verify the integration is live.",
    {},
    async () => {
      const cred = await resolveCredential();
      if (!cred) return NOT_CONNECTED;
      const { ok, status, json } = await api(cred, "GET", "/v1/status");
      if (!ok) {
        return text(`Could not reach Letter (HTTP ${status}).`, true);
      }
      const data = json as {
        contacts?: number;
        events?: number;
        connected?: boolean;
        project?: { name?: string };
      };
      const name = data.project?.name ?? cred.project?.name ?? "your project";
      return text(
        data.connected
          ? `Connected. ${name} has ${data.contacts ?? 0} contact(s) and ${data.events ?? 0} event(s).`
          : `${name} is set up but hasn't received any data yet. Trigger an identify/track call (or use send_test_event).`,
      );
    },
  );

  // send_test_event: prove the pipe end to end.
  server.tool(
    "send_test_event",
    "Send a test identify + track to Letter to prove the connection works. Optionally pass a userId/email.",
    {
      userId: z.string().optional(),
      email: z.string().optional(),
    },
    async ({ userId, email }) => {
      const cred = await resolveCredential();
      if (!cred) return NOT_CONNECTED;
      const uid = userId || `mcp_test_${Date.now()}`;
      const mail = email || `${uid}@example.com`;

      const idRes = await api(cred, "POST", "/v1/identify", {
        userId: uid,
        email: mail,
        traits: { name: "MCP Test", source: "mcp" },
      });
      if (!idRes.ok) {
        return text(`identify failed (HTTP ${idRes.status}).`, true);
      }
      const trackRes = await api(cred, "POST", "/v1/track", {
        userId: uid,
        event: "MCP Test Event",
        properties: { via: "@letterapp/mcp" },
      });
      if (!trackRes.ok) {
        return text(`track failed (HTTP ${trackRes.status}).`, true);
      }
      return text(
        `Sent a test contact (${uid}) and a "MCP Test Event". Check your Letter dashboard, or run check_connection.`,
      );
    },
  );

  // identify passthrough.
  server.tool(
    "identify",
    "Report a user to Letter (Segment-style identify). Use a stable userId.",
    {
      userId: z.string(),
      email: z.string().optional(),
      traits: z.record(z.any()).optional(),
    },
    async ({ userId, email, traits }) => {
      const cred = await resolveCredential();
      if (!cred) return NOT_CONNECTED;
      const res = await api(cred, "POST", "/v1/identify", {
        userId,
        email,
        traits,
      });
      return res.ok
        ? text(`Identified ${userId}.`)
        : text(`identify failed (HTTP ${res.status}).`, true);
    },
  );

  // track passthrough.
  server.tool(
    "track",
    "Report an event a user performed to Letter (Segment-style track).",
    {
      userId: z.string(),
      event: z.string(),
      properties: z.record(z.any()).optional(),
    },
    async ({ userId, event, properties }) => {
      const cred = await resolveCredential();
      if (!cred) return NOT_CONNECTED;
      const res = await api(cred, "POST", "/v1/track", {
        userId,
        event,
        properties,
      });
      return res.ok
        ? text(`Tracked "${event}" for ${userId}.`)
        : text(`track failed (HTTP ${res.status}).`, true);
    },
  );

  // send_email: transactional send.
  //
  // The one tool here with a side effect the user can see in their inbox, so
  // it is described in terms an agent can reason about: this is for mail the
  // *application* owes a specific person (a reset link, a receipt), not for
  // marketing, which belongs in a sequence or a broadcast.
  server.tool(
    "send_email",
    "Send one transactional email through Letter (like Postmark): a password reset, receipt, verification link, or alert to a specific person. Sends immediately from the project's verified domain. Not for marketing or newsletters - those belong in a sequence or broadcast. Supply an idempotencyKey when the caller might retry.",
    {
      to: z.string().describe("Recipient email address."),
      subject: z.string(),
      html: z.string().optional().describe("HTML body."),
      text: z
        .string()
        .optional()
        .describe("Plain-text body. Derived from html when omitted."),
      from: z
        .string()
        .optional()
        .describe(
          "Must be on a verified sending domain. Defaults to the project's From address.",
        ),
      fromName: z.string().optional(),
      replyTo: z.string().optional(),
      tag: z
        .string()
        .optional()
        .describe("Grouping label, e.g. password-reset."),
      metadata: z.record(z.string()).optional(),
      idempotencyKey: z
        .string()
        .optional()
        .describe("A replay with the same key returns the original send."),
    },
    async (args) => {
      const cred = await resolveCredential();
      if (!cred) return NOT_CONNECTED;
      if (!args.html && !args.text) {
        return text("Provide `html`, `text`, or both.", true);
      }
      const res = await api(cred, "POST", "/v1/send", args);
      if (!res.ok) {
        const err = (res.json as { error?: { message?: string } })?.error;
        return text(
          `Send failed (HTTP ${res.status}): ${err?.message ?? "unknown error"}`,
          true,
        );
      }
      const data = res.json as {
        id: string;
        messageId: string | null;
        replayed: boolean;
      };
      return text(
        data.replayed
          ? `Already sent: that idempotency key returned the original message (${data.id}).`
          : `Sent to ${args.to}. Letter id ${data.id}${
              data.messageId ? `, provider message id ${data.messageId}` : ""
            }.`,
      );
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(
    `letter-mcp failed to start: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
