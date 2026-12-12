---
name: oneshot
description: Add a new one-shot project to the One Shotted Org archive, or refresh existing entries. Use when the user gives a prompt to one-shot ("/oneshot <prompt>", "one-shot this: ...") or asks to refresh descriptions/screenshots ("/oneshot refresh [slug]").
---

# /oneshot

Archive rule: **one prompt in, one build out.** The user's prompt is shown publicly, verbatim. No follow-up questions to the user about the build itself — make the calls yourself. Read `CLAUDE.md` first: everything here is public.

You are the orchestrator. Delegate:
- Building → `oneshot-builder` agent (Sonnet).
- Titles, summaries, tags, copy → `oneshot-describer` agent (Haiku).
- You verify, test, commit, push.

## Mode A — new project: `/oneshot <prompt>`

1. **Capture the prompt verbatim.** Everything after `/oneshot` (or the whole message if the user just pasted a prompt) is the prompt. Do not fix typos, trim, or reword. If it contains personal info (names, emails, paths, locations), stop and ask the user before writing it anywhere.
2. **Slug.** Short kebab-case from the gist (e.g. `pixel-weather`). Must be unique under `projects/`.
3. **Scaffold.** `npm run new -- <slug>` then write the prompt to `projects/<slug>/PROMPT.md` exactly as given (one trailing newline).
4. **Build.** Launch `oneshot-builder` with: the slug, the verbatim prompt, and nothing else that changes the ask. It works only inside `projects/<slug>/`.
5. **Verify it runs.** `npm run build && npm run serve`, open `http://localhost:4173/projects/<slug>/` in the built-in browser, check desktop + mobile (resize to 390x844), console errors. If broken, send the builder the concrete failure (SendMessage to the same agent). Fixing bugs is allowed; changing what the prompt asked for is not.
6. **Describe.** Launch `oneshot-describer` with the slug. It fills `title`, `summary`, `tags` in `projects/<slug>/project.json`.
7. **Finalize metadata** in `project.json`: `model` = the model that orchestrated (e.g. "Claude Opus 5.5"), `date` = today, `entry` = `index.html` (or `null` for non-web builds), `status` = `published`.
8. **Screenshot.** `npm run screenshot -- <slug>`, then Read the PNG and confirm it shows the real build (not blank / loading). Retake if needed.
9. **Test.** `npm run test:all`. Must be green, including the privacy scan.
10. **Transcript (private).** `npm run transcript -- <slug>` → `transcripts/<slug>/` (gitignored, never commit). Re-run at the very end of the session so the copy is complete.
11. **Commit + push** as `oneshottedorg` (repo-local git identity is already set):
    ```bash
    git add -A && git status --short   # confirm nothing under transcripts/ is staged
    git commit -m "Add #NNN <title>"   # plus the attribution trailer
    GH_TOKEN=$(gh auth token --user oneshottedorg) git -c credential.helper= -c "credential.helper=!gh auth git-credential" push
    ```
    Never switch the global `gh` account; always scope the token to the command like above.
12. **Confirm deploy.** `GH_TOKEN=$(gh auth token --user oneshottedorg) gh run watch --repo oneshottedorg/oneshottedorg.github.io --exit-status` (background it), then check `https://oneshottedorg.github.io/p/<slug>/`.
13. **Report** to the user: live link, detail page link, one-line summary, test result.

## Mode B — refresh: `/oneshot refresh [slug]`

For one slug (or every published project if none given): run `oneshot-describer` to rewrite title/summary/tags from the prompt and current code, `npm run screenshot -- [slug]`, `npm run test:all`, commit "Refresh <slug>" and push as above. Never edit any `PROMPT.md`.

## Hard rules

- `PROMPT.md` files are immutable once written. The root `PROMPT.md` is entry #000.
- `transcripts/` stays gitignored until the user says otherwise.
- No local paths, real names, emails, hostnames in any committed file or reply.
- Builds should be static web (HTML/CSS/JS, relative paths) so they run on GitHub Pages, unless the prompt clearly demands otherwise — then set `entry: null` and include a `README.md` in the project folder on how to run it.
