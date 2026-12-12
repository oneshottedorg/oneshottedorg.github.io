# One Shotted Org

Every project here was built by AI from a single prompt, shown exactly as written.

Live archive: https://oneshottedorg.github.io/

## The rule

- One prompt per project. No follow-ups, no corrections, no hand edits.
- The prompt is shown verbatim, next to what got built.
- Prompts are never edited after the fact. Flaws stay in.

## Repo layout

- `projects/<slug>/` one folder per project:
  - `project.json` site metadata
  - `PROMPT.md` the prompt, verbatim
  - `screenshot.png` the build, as captured
  - the build itself
- `src/` site source
- `scripts/` new-project, screenshot and build tooling
- `tests/` unit, privacy and Playwright tests (desktop and mobile)
- `transcripts/` saved chat transcripts. Gitignored, not published.
- `PROMPT.md` at the root is entry #000, the archive site itself.

## Adding a project

In Claude Code, in this folder, run the project skill:

```
/oneshot <your prompt>
```

Manual fallback:

1. `npm run new -- <slug>`
2. Paste the prompt into `projects/<slug>/PROMPT.md`, verbatim.
3. Build the project in its folder.
4. `npm run screenshot -- <slug>`
5. `npm run test:all`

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
