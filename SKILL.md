---
name: letter-mcp
description: MCP server that gives an agent tools to set up and verify a Letter (product email automation) integration, and to send transactional email. Reads the credential written by `npx @letterapp/cli` (~/.letter/credentials.json), so no API key lives in the MCP config or chat. Tools: setup_guide, check_connection, send_test_event, identify, track, send_email.
homepage: https://letter.app
metadata: {"clawdbot":{"emoji":"✉️"}}
---

## Add the Letter MCP server if it isn't configured

Add to your MCP client config (e.g. `mcp.json`):

```json
{
  "mcpServers": {
    "letter": { "command": "npx", "args": ["-y", "@letterapp/mcp"] }
  }
}
```

npm: https://www.npmjs.com/package/@letterapp/mcp
github: https://github.com/vincenzor/letter-mcp
website: https://letter.app

---

| Property | Value |
|----------|-------|
| **name** | letter-mcp |
| **description** | MCP tools to set up and verify a Letter integration, and send transactional email |
| **tools** | setup_guide, check_connection, send_test_event, identify, track, send_email |

---

## Core Workflow

The job is to wire Letter into the current project. Do NOT ask the user to paste
an API key. Authentication happens via the CLI's browser confirmation; this
server just reads the resulting credential.

1. **Authenticate** — if no credential exists, the user runs `npx @letterapp/cli`
   from the project root (browser confirm). This server then resolves the key.
2. **Read the guide** — call `setup_guide` for the current integration steps.
3. **Integrate** — add `identify` / `track` calls using the installed SDK.
4. **Verify** — call `check_connection` (or `send_test_event` to prove the pipe).

---

## Tools

| Tool | When to use |
| --- | --- |
| `setup_guide` | Start here. Returns the current step-by-step integration guide as markdown. |
| `check_connection` | Confirm the project has received contacts/events. Use to verify the integration is live. |
| `send_test_event` | Prove the pipe end to end without app code. Optional `userId` / `email`. |
| `identify` | Report a user: `userId` (stable), optional `email`, `traits`. |
| `track` | Report an event: `userId`, `event`, optional `properties`. |
| `send_email` | Send one transactional email to a specific person: `to`, `subject`, `html`/`text`, optional `from`, `replyTo`, `tag`, `metadata`, `idempotencyKey`. |

---

## Common Gotchas

1. **Never ask for or paste an API key.** The key is provisioned by the CLI's
   browser-approved device flow and stored in `~/.letter/credentials.json`. This
   server reads it automatically; there is no key field in the MCP config.
2. **"Not connected" results mean the credential is missing.** Have the user run
   `npx @letterapp/cli` from the project root first, then retry the tool.
3. **Zero counts ≠ broken.** `check_connection` returning zero contacts/events
   means the SDK calls haven't fired yet, not that auth failed. Use
   `send_test_event` to confirm the connection itself.
4. **Local / self-host.** Set `LETTER_BASE_URL` (API) and `LETTER_DOCS_URL`
   (docs) in the server's environment to target a non-production instance.
5. **CI without the CLI.** Set `LETTER_API_KEY` in the environment to override
   the credential file.
6. **`send_email` really sends.** It is the only tool with a visible side
   effect. Use it for mail the app owes a specific person (reset link, receipt,
   alert), never for marketing - that belongs in a sequence or a broadcast.
   Pass `idempotencyKey` anywhere the call might be repeated.

---

## Quick Reference

```text
setup_guide                         # get the current integration steps
check_connection                    # has the project received data?
send_test_event { }                 # send a test identify + track
identify { userId, email?, traits? }
track    { userId, event, properties? }
send_email { to, subject, html?, text?, from?, tag?, idempotencyKey? }
```

Prerequisite (run once, in a terminal): `npx @letterapp/cli`
