# Publishing `@letterapp/mcp`

Internal release notes. Not shipped with the package.

## One-time setup

You need an npm account that's a member of the `letterapp` org (already created
for `@letterapp/node`).

```bash
npm login
```

## Cutting a release

```bash
# 1. Bump the version. While at 0.x:
#    minor for new tools/behavior, patch for fixes, major only at 1.0.
npm version patch   # or: minor / major

# 2. Inspect what's about to ship. `prepublishOnly` runs the build for you.
npm publish --dry-run

#    Confirm the tarball contains only:
#      - dist/**
#      - README.md
#      - LICENSE
#      - package.json

# 3. Publish for real.
npm publish

# 4. Push the commit + the tag npm version created.
git push --follow-tags
```

`publishConfig.access: "public"` makes scoped publishes public by default.

## What lives where

| File             | Purpose                                              |
| ---------------- | ---------------------------------------------------- |
| `src/`           | TypeScript source. `src/index.ts` starts the server. |
| `dist/`          | Build output. Created by `npm run build`. Shipped; gitignored. |
| `tsconfig.json`  | Self-contained build config (`NodeNext`, emits to `dist/`). |
| `README.md`      | npm landing page.                                    |
| `LICENSE`        | MIT.                                                 |
