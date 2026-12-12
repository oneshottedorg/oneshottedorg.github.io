# One Shotted Org

Projects built by AI from a single prompt, with the prompt shown next to the result.

Live archive: https://oneshottedorg.github.io/

## The rule

- One prompt per project is the goal.
- Some projects needed follow-ups. Those are listed in full, in order, after the first prompt.
- The archive site itself (#000) took more than one prompt, and says so.
- Prompts are not edited after the fact. Flaws stay in.

## Repo layout

- `projects/<slug>/` one folder per project:
  - `project.json` site metadata
  - `PROMPT.md` the prompt
  - `prompts/2.md`, `prompts/3.md`… follow-up prompts, if any
  - `screenshot.png` the build, as captured
  - the build itself
- `PROMPT.md` at the root is entry #000, the archive site itself
- `prompts/` follow-up prompts for #000, if any
- `src/` site source
- `scripts/` new-project, prompt, screenshot and build tooling
- `tests/` unit, privacy and Playwright tests (desktop and mobile)
- `transcripts/` saved chat transcripts. Gitignored, not published.

## Adding a project

In Claude Code, in this folder, describe what you want built. The CLAUDE.md here sends it through the `oneshot` skill automatically. `/oneshot <prompt>` also works.

Manual:

1. `npm run new -- <slug>`
2. Put the prompt in `projects/<slug>/PROMPT.md`.
3. Build the project in its folder.
4. For any follow-up prompt: `npm run prompt -- <slug> --file <path>`
5. `npm run screenshot -- <slug>`
6. `npm run test:all`

## Local dev

```
npm install
npm run build
npm run serve     # http://localhost:4173
npm test
npm run test:e2e
```

## CI and deploy

Every push runs the unit, privacy and Playwright tests, then deploys to GitHub Pages.

## License

Code: MIT unless a project says otherwise.
