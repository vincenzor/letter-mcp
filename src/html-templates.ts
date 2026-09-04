/**
 * Custom HTML email templates — layout wrappers around the TipTap body.
 * Contract mirrors the API (`validateHtmlSource`) and /docs/templates.
 */

export const CONTENT_TAG_TRIPLE = "{{{content}}}";
export const CONTENT_TAG_DOUBLE = "{{content}}";
export const UNSUBSCRIBE_URL_TAG = "{{unsubscribe_url}}";
export const UNSUBSCRIBE_LINK_TAG = "{{{unsubscribe}}}";
export const HTML_SOURCE_MAX_BYTES = 500_000;

export function hasContentTag(html: string): boolean {
  return html.includes(CONTENT_TAG_TRIPLE) || html.includes(CONTENT_TAG_DOUBLE);
}

export function hasUnsubscribeTag(html: string): boolean {
  return (
    html.includes(UNSUBSCRIBE_URL_TAG) || html.includes(UNSUBSCRIBE_LINK_TAG)
  );
}

export function validateHtmlSource(
  html: string,
): { ok: true } | { ok: false; message: string } {
  if (new TextEncoder().encode(html).length > HTML_SOURCE_MAX_BYTES) {
    return { ok: false, message: "HTML template is too large (max 500 KB)." };
  }
  if (!hasContentTag(html)) {
    return {
      ok: false,
      message: `Add a ${CONTENT_TAG_TRIPLE} tag where the email body should go.`,
    };
  }
  return { ok: true };
}

export const HTML_TEMPLATE_GUIDE = [
  "# Custom HTML email templates",
  "",
  "A template is the chrome around a sequence or broadcast email. Three kinds:",
  "",
  "- **Visual** / **Text only** — `html_source` is null. TipTap body through MJML.",
  "- **Custom HTML** — `html_source` is a layout wrapper. Sequences and broadcasts",
  "  still author the body in TipTap; Letter inserts that body at send time.",
  "",
  "This is an available option. Use it when the user wants their own header,",
  "footer, or 600px table chrome.",
  "",
  "## Mandatory tags",
  "",
  "| Tag | Required | Role |",
  "| --- | --- | --- |",
  "| `{{{content}}}` (or `{{content}}`) | **yes** | Slot for the TipTap body. Saving without it is rejected. |",
  "| `{{unsubscribe_url}}` | should | Per-recipient unsubscribe URL. Put it in `<a href=\"{{unsubscribe_url}}\">`. |",
  "| `{{{unsubscribe}}}` | alternative | Replaced with a ready-made Unsubscribe `<a>`. |",
  "",
  "If neither unsubscribe tag is present, Letter appends a footer.",
  "The Sent with Letter badge is appended unless `hide_badge` is true (paid plans).",
  "`List-Unsubscribe` headers are always added by the renderer.",
  "Max 500 KB. HTML is sanitized and CSS is inlined at send time.",
  "",
  "## Auth",
  "",
  "These tools use the workspace PAT (`lt_pat_*`) from `letter login`",
  "(`~/.letter/credentials.json`) or `LETTER_PAT`. The project ingestion key",
  "(`LETTER_API_KEY` / `lt_live_*`) cannot create templates.",
  "Pass `project` or set `LETTER_PROJECT` if no project is connected.",
  "",
  "## Tools",
  "",
  "- `list_templates` — id, name, is_default, kind (`html` or `visual`)",
  "- `get_template` — one template, including `html_source`",
  "- `create_html_template` — `{ name, html_source, hide_badge? }` (`html_source` must include `{{{content}}}`)",
  "- `update_html_template` — `{ id, html_source?, name?, hide_badge? }` (`html_source: null` clears the layout)",
  "",
  "## CLI equivalent",
  "",
  "```bash",
  "letter templates schema",
  "letter templates create --name \"Launch layout\" --html-source @layout.html",
  "letter templates create --name \"Launch layout\" --html-source @layout.html --hide-badge true",
  "```",
  "",
  "## Minimal layout",
  "",
  "```html",
  "<!DOCTYPE html>",
  "<html><body>",
  "  {{{content}}}",
  "  <p><a href=\"{{unsubscribe_url}}\">Unsubscribe</a></p>",
  "</body></html>",
  "```",
  "",
  "Docs: https://letter.app/docs/templates",
].join("\n");

export type TemplateRow = {
  id: string;
  name: string;
  is_default?: boolean;
  html_source?: string | null;
  created_at?: string;
  updated_at?: string;
  design?: unknown;
};

export function summarizeTemplate(t: TemplateRow) {
  return {
    id: t.id,
    name: t.name,
    is_default: t.is_default ?? false,
    kind: t.html_source != null ? "html" : "visual",
    updated_at: t.updated_at ?? null,
  };
}
