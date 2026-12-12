# One Shotted Org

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
