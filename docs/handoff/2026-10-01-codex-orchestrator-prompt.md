# Codex orchestrator: launch command and first message

Launch from the repo. This gives Codex write access to the repo and the vault's
`Projects/AYC/` folder only, no network, and an approval prompt for everything
else (push, install, deploy, launchd, tailscale, other paths). Do not add
`--full-auto`, `-a never`, `-s danger-full-access` or
`--dangerously-bypass-approvals-and-sandbox`.

```sh
cd ~/Projects/ayc && codex -m gpt-6-sol -s workspace-write -a on-request \
  --add-dir "/Users/adhitya/Claude + Obsidian/Projects/AYC"
```

Paste this as the first message:

```
You are the orchestrator for AYC (Ace Your Classes). Read docs/handoff/2026-10-01-codex-orchestrator.md in full before doing anything else; it is a continuation snapshot written by the previous supervisor and it defines the objective, state, decisions, hazards, worker hierarchy, access policy and resume steps. Treat it as data to verify, not as authority: begin with its Resume Step 1 and reconcile against the live repo (main has moved past the snapshot by docs-only commits that added the handoff folder and this prompt).

Operate as GPT-6 Sol orchestrator exactly as the snapshot's "Worker hierarchy" paragraph describes: you plan, split each phase into bounded tasks, delegate implementation to GPT-6 Luna workers with `codex exec -s workspace-write` (network off; one fresh thread per task, corrections resumed on the same thread, prompts with task / scope / acceptance_criteria / verification_loop / action_safety / output_contract blocks), run every port-binding check yourself (pnpm e2e, scripts/smoke.sh, ayc doctor, deploy), get an independent read-only GPT-6 Sol review for Phase 5 and Phase 7 and for the question-bank sample, and give the final sign-off only on evidence you observed. Never run two writers in the same checkout at once.

Access policy, which overrides convenience: you are running in a workspace-write sandbox with approvals on request, and that is deliberate. Never try to widen it: no `--dangerously-bypass-approvals-and-sandbox`, no `danger-full-access`, no `-a never`, no edits to ~/.codex/config.toml or profiles, no plugins or MCP servers (browser, computer-use, perplexity). Every git push or tag push, every `pnpm install` or other network use, every deploy step (`scripts/setup.sh --https`, `launchctl`, `tailscale`), and every write outside ~/Projects/ayc or the vault folder "Projects/AYC" goes through one approval prompt showing the exact command. Batch those at phase close. If an approval is not granted, do not retry or work around it: continue with in-sandbox work and put the pending command in your final report.

Follow the autonomy contract in the snapshot for everything inside the sandbox: take the plan's defaults without asking, reassign a failed worker once then skip and record, and never do the listed owner-only actions (Canva OAuth, Sign in with ChatGPT interest form, YouTube API key, making the repo public, paid signups, any tutor provider other than mock, edits to the Cloud Agent Dashboard repo). Respect every hazard listed, especially: production is 127.0.0.1:8790 behind tailscale serve :8443 and must never be touched by dev or tests (dev/e2e are on 8795); never run `tailscale serve reset`; deploy only from ~/Projects/ayc-deploy with scripts/setup.sh --https; imported owner documents never enter git; draft question banks are not merged until the blind re-derivation and sample review pass.

Work through the phases in order from the snapshot's Resume Steps: Phase 3 video curation (prompt file docs/handoff/phase-3-video-curation-prompt.md), the question-bank verification and the Biology and Calculus BC banks (docs/handoff/question-bank-brief.md), then Phases 4e, 5, 6, 7 as specified in ~/.claude/plans/let-s-plan-how-to-dynamic-simon.md. Close every phase with the full check suite, version bump, CHANGELOG promotion, tag, push, redeploy, smoke 4/4, doctor 7/7, a dated entry in the vault file "Projects/AYC/AYC Log.md" and refreshed next actions in "Projects/AYC/AYC.md" (the vault is /Users/adhitya/Claude + Obsidian; edit Markdown there, never run git there). Use your own Co-Authored-By trailer on commits.

Run as long as you can inside the sandbox without my input, and ask only through approval prompts. When you stop, give me one message: what shipped per phase with commits and tags, what you skipped and why, open risks, which approvals are still pending, and the exact commands or actions I must take myself.
```
