# @letterapp/mcp

[![npm version](https://img.shields.io/npm/v/@letterapp/mcp)](https://www.npmjs.com/package/@letterapp/mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](./LICENSE)

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives your AI coding agent tools to set up and verify a [Letter](https://letter.app) integration.

It reads the credential written by `npx @letterapp/cli` (`~/.letter/credentials.json`), so **your MCP config never contains a secret**.

## Setup

First authenticate once from your project:

```bash
npx @letterapp/cli
```

This opens a browser to confirm and writes `LETTER_API_KEY` to `.env.local` plus `~/.letter/credentials.json` (used by this server). The key is never printed to your terminal or chat.

Then add the server to your MCP client (e.g. `mcp.json`):

```json
{
  "mcpServers": {
    "letter": {
      "command": "npx",
      "args": ["-y", "@letterapp/mcp"]
    }
  }
}
```

No API key in the config. The server resolves it from `~/.letter/credentials.json`, or from `LETTER_API_KEY` in the environment (handy for CI).

## Tools

| Tool | Description |
| --- | --- |
| `setup_guide` | Returns Letter's step-by-step integration guide (markdown). |
| `check_connection` | Reports whether the connected project has received any contacts or events. |
| `send_test_event` | Sends a test `identify` + `track` to prove the pipe works. |
| `identify` | Report a user (`userId`, optional `email`, `traits`). |
| `track` | Report an event (`userId`, `event`, optional `properties`). |

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `LETTER_API_KEY` | (from credential file) | Overrides the stored credential. |
| `LETTER_BASE_URL` | `https://api.letter.app` | API origin (self-host/dev). |
| `LETTER_DOCS_URL` | `https://letter.app` | Docs origin used by `setup_guide`. |

## License

MIT
