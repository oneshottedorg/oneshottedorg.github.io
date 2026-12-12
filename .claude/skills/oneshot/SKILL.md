---
name: oneshot
description: Default workflow in this folder. Use for ANY request to build, code, make, change or fix something here — new projects, follow-ups on existing projects, changes to the archive site — and for "/oneshot <prompt>" or "/oneshot refresh [slug]".
---

# /oneshot

Archive rule: **one prompt in, one build out.** The user's prompt is shown publicly, verbatim. No follow-up questions to the user about the build itself — make the calls yourself. Read `CLAUDE.md` first: everything here is public.

You are the orchestrator. Delegate:
- Building → `oneshot-builder` agent (Sonnet).
- Titles, summaries, tags, copy → `oneshot-describer` agent (Haiku).
- You verify, test, commit, push.

## Timing — start and stop the clock for every prompt

Build time on the site comes from `sessions` (UTC only — never local times or time zones):
- **Start** right after the prompt file is written (Mode A step 3, Mode C step 1): `npm run timer -- start <slug|000>`.
- **Stop** as the very last step, after the deploy is confirmed (Mode A step 12): `npm run timer -- stop <slug|000>`, then commit + push that one-line change (it's the only thing a final "Record build time" commit contains; credit trailers still required).
- Overlapping prompts are fine; the site counts the union, not the sum.

## Mode A — new project: `/oneshot <prompt>`

1. **Capture the prompt verbatim.** Everything after `/oneshot` (or the whole message if the user just pasted a prompt) is the prompt. Do not fix typos, trim, or reword. If it contains personal info (names, emails, paths, locations), stop and ask the user before writing it anywhere.
2. **Slug.** Short kebab-case from the gist (e.g. `pixel-weather`). Must be unique under `projects/`.
3. **Scaffold.** `npm run new -- <slug>` then write the prompt to `projects/<slug>/PROMPT.md` exactly as given (one trailing newline). Then `npm run timer -- start <slug>`.
4. **Build.** Launch `oneshot-builder` with: the slug, the verbatim prompt, and nothing else that changes the ask. It works only inside `projects/<slug>/`.
5. **Verify it runs.** `npm run build && npm run serve`, open `http://localhost:4173/projects/<slug>/` in the built-in browser, check desktop + mobile (resize to 390x844), console errors. If broken, send the builder the concrete failure (SendMessage to the same agent). Fixing bugs is allowed; changing what the prompt asked for is not.
6. **Describe.** Launch `oneshot-describer` with the slug. It fills `title`, `summary`, `tags` in `projects/<slug>/project.json`.
7. **Finalize metadata** in `project.json`: `date` = today, `entry` = `index.html` (or `null` for non-web builds), `status` = `published`, and `agents` (see **Credits** below).
8. **Screenshot.** `npm run screenshot -- <slug>`, then Read the PNG and confirm it shows the real build (not blank / loading). Retake if needed.
9. **Test.** `npm run test:all`. Must be green, including the privacy scan.
10. **Transcript (private).** `npm run transcript -- <slug>` → `transcripts/<slug>/` (gitignored, never commit). Re-run at the very end of the session so the copy is complete.
11. **Commit + push** as `oneshottedorg` (repo-local git identity is already set):
    ```bash
    git add -A && git status --short   # confirm nothing under transcripts/ is staged
    TZ=UTC git commit -F <msgfile>     # "Add #NNN <title>" + credit trailers, see Credits. TZ=UTC keeps the local time zone out of public commit dates.
    GH_TOKEN=$(gh auth token --user oneshottedorg) git -c credential.helper= -c "credential.helper=!gh auth git-credential" push
    ```
    Never switch the global `gh` account; always scope the token to the command like above.
12. **Confirm deploy.** `GH_TOKEN=$(gh auth token --user oneshottedorg) gh run watch --repo oneshottedorg/oneshottedorg.github.io --exit-status` (background it), then check `https://oneshottedorg.github.io/p/<slug>/`.
13. **Stop the clock.** `npm run timer -- stop <slug>`, commit "Record build time #NNN" (with credit trailers), push.
14. **Report** to the user: live link, detail page link, one-line summary, build time, test result.

## Mode B — refresh: `/oneshot refresh [slug]`

For one slug (or every published project if none given): run `oneshot-describer` to rewrite title/summary/tags from the prompt and current code, `npm run screenshot -- [slug]`, `npm run test:all`, commit "Refresh <slug>" and push as above. Never edit any `PROMPT.md`.

## Mode C — follow-up prompt on an existing project (or the site itself, slug `000`)

One prompt is the goal, but if the user sends more about an existing project:
1. Write the user's message, as typed, to a temp file in the scratchpad, then `npm run prompt -- <slug> --file <tmp>` (appends `projects/<slug>/prompts/N.md`, or root `prompts/N.md` for `000`). Then `npm run timer -- start <slug>`.
2. Do the work (builder agent for project code, describer for copy).
3. Verify, screenshot if visuals changed, `npm run test:all`, transcript, commit "Update #NNN: <what>", push, confirm deploy, stop the clock — same as Mode A steps 5–14.

Every prompt shows in full on the project's page; the home list shows a short excerpt of prompt 1.

## Credits — every model that touched it, exact version

Track this as you go: every agent you run, its exact model and what it did.

- **Your own model:** take the exact name from your system prompt (e.g. "Claude Opus 5.5"). You are the `orchestrator`.
- **Subagents:** each must start its report with `Model: <exact model name>` (the agent definitions require it). Use what they report, never the alias (`sonnet`, `haiku`). If one doesn't say, ask it via SendMessage.
- **project.json** `agents` (root #000 uses `site.config.json` `agents`): one entry per distinct model+role, merged across all prompts for that project:
  ```json
  "agents": [
    { "model": "Claude Opus 5.5",   "role": "orchestrator", "did": "planned, reviewed, shipped" },
    { "model": "Claude Sonnet 5.5", "role": "subagent",     "did": "built the game" },
    { "model": "Claude Haiku 5.5",  "role": "subagent",     "did": "wrote title and summary" }
  ]
  ```
  Exactly one orchestrator per project (if a later prompt ran under a different orchestrator model, add it as `"role": "orchestrator"` only if the build allows, otherwise note it in `did`). The build fails if this is missing on a published project.
- **Commit message:** for each model that worked on *this commit*, one `Co-Authored-By` line and one `Agent` line. The repo's `commit-msg` hook (`.githooks/`, enabled via `git config core.hooksPath .githooks`) and the `commit credits` CI workflow reject commits without them:
  ```
  Add #004 Pixel weather

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
  Agent: Claude Opus 5.5 | orchestrator | planned, reviewed, shipped
  Agent: Claude Sonnet 5.5 | subagent | built the page
  ```
  These replace the generic attribution line.

## Hard rules

- Prompt files (`PROMPT.md`, `prompts/N.md`) are immutable once written. The root `PROMPT.md` + `prompts/` are entry #000.
- `transcripts/` stays gitignored until the user says otherwise.
- No local paths, real names, emails, hostnames in any committed file or reply.
- Builds should be static web (HTML/CSS/JS, relative paths) so they run on GitHub Pages, unless the prompt clearly demands otherwise — then set `entry: null` and include a `README.md` in the project folder on how to run it.
