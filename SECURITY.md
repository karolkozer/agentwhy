# Security policy

agentwhy reads Claude Code transcripts, which can hold live secrets, so a flaw here can matter more than in
most small command-line tools. Reports are welcome.

## Reporting a vulnerability

Open an issue with the bug report form:
<https://github.com/karolkozer/agentwhy/issues/new?template=bug_report.yml>

**An issue is public: anyone can read it as soon as you send it.** Please leave out real conversations,
keys and passwords, and the paths and file names of your own computer. A small made-up example is enough (a name like `.env` in
it is fine), and the fixtures in `tests/fixtures/synthetic/` show the shape.

If a real key gets into the issue, revoke it immediately. If a password gets in, change it immediately. Editing the issue
does not take it back: its earlier versions can still be read, and people who follow the repository may already have it in
an email.

Say what you found, the steps that reproduce it, and the version. `npm ls -g @agentwhy/cli` shows the one you installed, or
`npm ls @agentwhy/cli` inside a project that installed it. If you run agentwhy with npx, include the exact command you ran
and the version if you know it. Say whether the problem also happens with `npx @agentwhy/cli@latest`. If it does, include
the version shown by `npm view @agentwhy/cli version`.

I will acknowledge a report as soon as I can, tell you whether I agree it is a vulnerability, and credit you in
the release notes unless you would rather not be named.

## What counts

- A secret value, or text that carried one, reaching a report, the terminal, a log or a file it should not.
- The local page served by `agentwhy start` accepting a request it should refuse (another origin, another
  host name, a missing token) or writing outside the project's settings and the tool's own files.
- A crafted transcript that makes the tool run something, write outside its output, or put script into a report.
- The published package containing something it should not.

## What does not

- A secret pattern the detector does not recognise. That is a detection gap, not a vulnerability. Please report it
  with the same form and a made-up key, never a real one.
- Anything that needs the attacker to already control your account or your Claude Code settings.

## Supported versions

Only the latest release receives fixes.
