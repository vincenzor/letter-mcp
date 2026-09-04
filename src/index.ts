declare const PKG_VERSION: string;
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  type Credential,
  type ManagementCredential,
  docsBase,
  resolveCredential,
  resolveManagementCredential,
  resolveProjectSlug,
} from "./credentials.js";
import {
  HTML_TEMPLATE_GUIDE,
  hasUnsubscribeTag,
  summarizeTemplate,
  validateHtmlSource,
  type TemplateRow,
} from "./html-templates.js";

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

const NOT_CONNECTED_MGMT = text(
  "No workspace PAT found. Custom HTML templates use the Management API (lt_pat_*). Run `npx @letterapp/cli` so it writes ~/.letter/credentials.json, or set LETTER_PAT. The project ingestion key (LETTER_API_KEY / lt_live_*) cannot create templates.",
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

async function managementApi(
  cred: ManagementCredential,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  pathname: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const res = await fetch(`${cred.baseUrl}${pathname}`, {
    method,
    headers: {
      authorization: `Bearer ${cred.pat}`,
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

function managementError(
  status: number,
  json: unknown,
  fallback: string,
): TextResult {
  const err = (json as { error?: { message?: string } })?.error;
  return text(
    `${fallback} (HTTP ${status}): ${err?.message ?? "unknown error"}`,
    true,
  );
}

async function withProject(
  project: string | undefined,
): Promise<
  | { ok: true; cred: ManagementCredential; slug: string }
  | { ok: false; result: TextResult }
> {
  const cred = await resolveManagementCredential();
  if (!cred) return { ok: false, result: NOT_CONNECTED_MGMT };
  const slug = resolveProjectSlug(cred, project);
  if (!slug) {
    return {
      ok: false,
      result: text(
        "No project slug. Pass `project`, set LETTER_PROJECT, or run `npx @letterapp/cli` to connect a project.",
        true,
      ),
    };
  }
  return { ok: true, cred, slug };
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

  // Custom HTML templates. These are layout wrappers around the TipTap body
  // ({{{content}}} required, {{unsubscribe_url}} recommended). They hit the
  // Management API with the workspace PAT, not the project ingestion key.
  server.tool(
    "html_template_guide",
    "How to create a custom HTML email template in Letter. Returns the tag contract: {{{content}}} is required (TipTap body slot); {{unsubscribe_url}} (or {{{unsubscribe}}}) should be in the footer. Use this before create_html_template. Templates are chrome around sequence/broadcast bodies, not a replacement for the composer.",
    {},
    async () => {
      try {
        for (const path of ["/docs/templates/raw.txt", "/docs/templates/raw"]) {
          const res = await fetch(`${docsBase()}${path}`, {
            headers: { "user-agent": USER_AGENT },
          });
          if (res.ok) return text(await res.text());
        }
      } catch {
        // fall through to the built-in contract
      }
      return text(HTML_TEMPLATE_GUIDE);
    },
  );

  server.tool(
    "list_templates",
    "List email templates in the connected Letter project. Each row has id, name, is_default, and kind (`html` = custom HTML layout with html_source, `visual` = Visual or Text-only). Use get_template to read html_source. Custom HTML layouts must include {{{content}}} and should include {{unsubscribe_url}}.",
    {
      project: z
        .string()
        .optional()
        .describe("Project slug. Defaults to LETTER_PROJECT or the project from letter login."),
    },
    async ({ project }) => {
      const ctx = await withProject(project);
      if (!ctx.ok) return ctx.result;
      const res = await managementApi(
        ctx.cred,
        "GET",
        `/v1/projects/${ctx.slug}/templates`,
      );
      if (!res.ok) {
        return managementError(res.status, res.json, "Could not list templates");
      }
      const rows = ((res.json as { data?: TemplateRow[] })?.data ?? []).map(
        summarizeTemplate,
      );
      return text(JSON.stringify({ project: ctx.slug, data: rows }, null, 2));
    },
  );

  server.tool(
    "get_template",
    "Get one email template, including html_source when it is a custom HTML layout. Visual / Text-only templates have html_source: null.",
    {
      id: z.string().describe("Template id."),
      project: z
        .string()
        .optional()
        .describe("Project slug. Defaults to LETTER_PROJECT or the project from letter login."),
    },
    async ({ id, project }) => {
      const ctx = await withProject(project);
      if (!ctx.ok) return ctx.result;
      const res = await managementApi(
        ctx.cred,
        "GET",
        `/v1/projects/${ctx.slug}/templates/${encodeURIComponent(id)}`,
      );
      if (!res.ok) {
        return managementError(res.status, res.json, "Could not get template");
      }
      return text(JSON.stringify(res.json, null, 2));
    },
  );

  server.tool(
    "create_html_template",
    "Create a custom HTML email template (layout wrapper). html_source MUST include {{{content}}} (or {{content}}) where the TipTap body is inserted. Include {{unsubscribe_url}} in an <a href> (or {{{unsubscribe}}} for a ready-made Unsubscribe link). If those unsubscribe tags are missing, Letter appends a footer. The Sent with Letter badge is appended unless hide_badge is true (paid plans). Max 500 KB. Sequences and broadcasts still author the body in TipTap — this is the chrome around it. Call html_template_guide first if you have not read the contract.",
    {
      name: z.string().describe("Internal template name."),
      html_source: z
        .string()
        .describe(
          "HTML layout. MUST include {{{content}}} (or {{content}}). SHOULD include {{unsubscribe_url}} or {{{unsubscribe}}}.",
        ),
      hide_badge: z
        .boolean()
        .optional()
        .describe(
          'Hide the "Sent with Letter" badge at the bottom of the email. Paid plans can hide it. Defaults to false (badge shown).',
        ),
      project: z
        .string()
        .optional()
        .describe("Project slug. Defaults to LETTER_PROJECT or the project from letter login."),
    },
    async ({ name, html_source, hide_badge, project }) => {
      const check = validateHtmlSource(html_source);
      if (!check.ok) return text(check.message, true);
      const ctx = await withProject(project);
      if (!ctx.ok) return ctx.result;
      const payload: Record<string, unknown> = { name, html_source };
      if (hide_badge !== undefined) payload.hide_badge = hide_badge;
      const res = await managementApi(
        ctx.cred,
        "POST",
        `/v1/projects/${ctx.slug}/templates`,
        payload,
      );
      if (!res.ok) {
        return managementError(res.status, res.json, "Could not create template");
      }
      const created = res.json as TemplateRow;
      const unsubNote = created.html_source && !hasUnsubscribeTag(created.html_source)
        ? " Letter will append an unsubscribe footer because {{unsubscribe_url}} / {{{unsubscribe}}} were omitted."
        : "";
      return text(
        `Created custom HTML template ${created.id} (${created.name}). Body slot: {{{content}}}.${unsubNote}`,
      );
    },
  );

  server.tool(
    "delete_contacts",
    "Delete one or more contacts from the Letter project by their external id (the userId passed to identify). Suppression list entries are kept: deleting a contact does not start mailing a suppressed address if they identify again. Uses the Management API (workspace PAT).",
    {
      external_ids: z
        .array(z.string())
        .min(1)
        .max(100)
        .describe("External ids (identify userId values) to delete."),
      project: z
        .string()
        .optional()
        .describe("Project slug. Defaults to LETTER_PROJECT or the project from letter login."),
    },
    async ({ external_ids, project }) => {
      const ctx = await withProject(project);
      if (!ctx.ok) return ctx.result;
      const res = await managementApi(
        ctx.cred,
        "POST",
        `/v1/projects/${ctx.slug}/contacts/bulk-delete`,
        { external_ids },
      );
      if (!res.ok) {
        return managementError(res.status, res.json, "Could not delete contacts");
      }
      const data = res.json as { deleted?: string[]; not_found?: string[] };
      const deleted = data.deleted ?? [];
      const missing = data.not_found ?? [];
      const parts = [`Deleted ${deleted.length} contact(s).`];
      if (deleted.length) parts.push(`Removed: ${deleted.join(", ")}.`);
      if (missing.length) {
        parts.push(`Not found: ${missing.join(", ")}.`);
      }
      parts.push("Suppression list entries were kept.");
      return text(parts.join(" "));
    },
  );

  server.tool(
    "update_html_template",
    "Update a custom HTML email template. html_source MUST include {{{content}}} (or {{content}}) when set to a string. Pass html_source: null to switch back to a Visual / Text-only template. Include {{unsubscribe_url}} in an <a href> (or {{{unsubscribe}}}) or Letter appends a footer. hide_badge toggles the Sent with Letter badge (paid plans).",
    {
      id: z.string().describe("Template id."),
      html_source: z
        .string()
        .nullable()
        .optional()
        .describe(
          "HTML layout (must include {{{content}}}), or null to clear the layout.",
        ),
      name: z.string().optional(),
      hide_badge: z
        .boolean()
        .optional()
        .describe(
          'Hide the "Sent with Letter" badge at the bottom of the email. Paid plans can hide it.',
        ),
      project: z
        .string()
        .optional()
        .describe("Project slug. Defaults to LETTER_PROJECT or the project from letter login."),
    },
    async ({ id, html_source, name, hide_badge, project }) => {
      if (
        html_source === undefined &&
        name === undefined &&
        hide_badge === undefined
      ) {
        return text("Provide `html_source`, `name`, and/or `hide_badge`.", true);
      }
      if (typeof html_source === "string") {
        const check = validateHtmlSource(html_source);
        if (!check.ok) return text(check.message, true);
      }
      const ctx = await withProject(project);
      if (!ctx.ok) return ctx.result;
      const body: Record<string, unknown> = {};
      if (html_source !== undefined) body.html_source = html_source;
      if (name !== undefined) body.name = name;
      if (hide_badge !== undefined) body.hide_badge = hide_badge;
      const res = await managementApi(
        ctx.cred,
        "PATCH",
        `/v1/projects/${ctx.slug}/templates/${encodeURIComponent(id)}`,
        body,
      );
      if (!res.ok) {
        return managementError(res.status, res.json, "Could not update template");
      }
      const updated = res.json as TemplateRow;
      if (updated.html_source == null) {
        return text(`Updated ${updated.id} (${updated.name}). Now Visual / Text-only.`);
      }
      return text(`Updated custom HTML template ${updated.id} (${updated.name}).`);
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
