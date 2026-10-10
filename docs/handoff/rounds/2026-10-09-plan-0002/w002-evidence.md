# W-002 evidence: main checkout node_modules shares the pnpm store again

Run 2026-10-09 23:50 EDT by the supervisor, outside any sandbox, with no build or dev server running from the main checkout (lsof showed only shells; the two node processes belong to ~/Projects/ayc-deploy and were left alone).

Steps: removed node_modules, apps/web/node_modules, apps/tutor-bridge/node_modules, packages/content/node_modules, packages/db/node_modules; ran `pnpm install --frozen-lockfile` (pnpm 12.8.1, node 26.9.0): exit 0, "Done in 559ms".

pnpm-lock.yaml md5 before and after: 2224f24ecd9a25aaa2351e44b92e1854 (unchanged, git status clean for it).

footprint.sh for node_modules: before 0.66 GB shown / 0.57 GB real (26135 files); after 0.66 GB shown / 0.00 GB real (26000 files).
Main checkout: 0.68 GB shown / 0.03 GB real. All five targets: 3.00 GB shown / 0.27 GB real, 89.46 GB free.

pnpm typecheck: exit 0. bash scripts/test/run.sh: exit 0, 41 PASS.
