# One Shotted Org

## Default workflow: every build request goes through `oneshot`

In this folder, whenever the user asks for something to be built, coded or made (with or without `/oneshot`), invoke the `oneshot` skill and follow it. The user's message is the project's prompt.

- A new thing to build → new project (`oneshot` Mode A).
- A follow-up about an existing project (fixes, changes) → append the user's message as that project's next prompt (`npm run prompt -- <slug> --file <tmp>`), then do the work, retest, commit and push (`oneshot` Mode C).
- Changes to the archive site itself → same as a follow-up, slug `000` (prompts live in root `PROMPT.md` + `prompts/N.md`).
- Questions, chat, or "refresh" requests don't add a prompt.
- Archive site design: the orchestrator owns design decisions and keeps `docs/DESIGN.md` current; builder agents implement it. Review screenshots (desktop + mobile, light + dark) before shipping any visual change.

Credit every model that works on anything here by exact name and version (e.g. "Claude Opus 5.5", never "sonnet"): in each project's `agents` list (root: `site.config.json`) and in every commit as `Co-Authored-By` + `Agent: <model> | orchestrator|subagent | what it did` trailers. See the `oneshot` skill, "Credits". If `git config core.hooksPath` isn't `.githooks`, set it. Always commit with `TZ=UTC git commit ...` so commit dates don't reveal the local time zone.

Prompts are published as the user typed them, in full, on each project's page. Before saving one, strip nothing but ask the user first if it contains personal info (names, emails, paths, locations, account details).

Everything made here, and most chat transcripts, will be shown publicly to demo what AI can one-shot. Treat every reply, file, commit and tool command as public.

## Protect identity and personal information

Never let any of these show up in chat replies, code, files, commits, READMEs, issues, PRs, artifacts, or command output you repeat:

- Real names, emails, usernames, or other accounts of the owner or anyone else
- Local file paths (drive letters, user folders, network shares). Use paths relative to the project root.
- IP addresses, hostnames, machine names, network details
- Phone numbers, addresses, locations, time zones, or other personal details
- Keys, tokens, passwords, or other secrets

Rules:

- The only public identity is `oneshottedorg`.
- If a tool result contains any of the above, don't echo it. Summarize it or redact it as `[redacted]`.
- Avoid commands whose output would print personal details. If one is unavoidable, don't repeat what it printed.
- If a request would expose any of the above, say so and ask first.
