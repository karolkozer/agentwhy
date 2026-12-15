# Install agentwhy

Every way to start it, and what the setup asks. The short version is in the [README](../README.md#start).

You need Node 22 or later. Start it in your own project, the folder you build in: a report looks at one project at a
time. The npm package is `@agentwhy/cli`. `agent-why` on npm is a different project.

## In a terminal

Terminal on a Mac, PowerShell on Windows:

```bash
npx @agentwhy/cli
```

A page opens on your computer, and that is where you set everything up.

It does not work from an AI chat in your browser: a chat can't run anything on your computer.

## Claude Code

Works in a terminal, in VS Code, and in the Claude desktop app's Code tab, not Chat. Type the command above yourself, or
paste this to Claude Code:

```text
please run/install this npm package npx @agentwhy/cli and run agentwhy
```

Your AI may ask you first, since it is about to run a program from the internet on your computer. Say yes, or type the
command yourself.

## Claude Code plugin

With the plugin you don't have to remember the command. In a terminal, in Claude Code 2.1.275 or later:

```text
/plugin install agentwhy --marketplace karolkozer/agentwhy
```

Choose **Install for you**. In the Claude desktop app, add it from the Plugins window. Then type `/agentwhy:report` in a
conversation.

The plugin tells you in the chat when it sees your AI read a private file, in any project on this computer. It blocks
nothing until you choose what to block on its page. The steps for the desktop app, and how to remove it:
[the Claude Code plugin](reference.md#the-claude-code-plugin).

## Codex

In Codex or the ChatGPT desktop app, paste this. It can take a few minutes, then Codex sends you a link to open:

```text
please run/install this npm package npx --yes @agentwhy/cli start --detach and run agentwhy
```

Blocking in Codex is a check in your own `~/.codex/hooks.json`. agentwhy approves its own entries there and nothing else:
[how it blocks in Codex](reference.md#blocking).

## GitHub Copilot

On a Mac only. Its conversations are in the reports once you run agentwhy. Blocking is something you turn on: **Block in
Copilot too** in Settings, or in a terminal:

```bash
npx @agentwhy/cli init --copilot
```

agentwhy says nothing in Copilot's chat. [What it covers there](reference.md#each-ai).

## Windows

Windows is early. It is not measured yet, and the automatic tests run on Linux only. If you try it, [tell us how it goes](https://github.com/karolkozer/agentwhy/issues/36): "it just worked" helps too.

What is different on Windows today:

- `update agentwhy`, written in the chat, does not work yet. Run `npx @agentwhy/cli@latest` in your project instead, then
  press **Update** on the page.
- The checks start through `npx` each time. On a Mac only a project's shared settings do that, and the
  checks in your own settings run a copy kept in your home folder.
- The system notification works on a Mac only. The messages in the chat don't need it.
- Keeping your AI away from places outside a project, with **Everything on this computer** or `protect`, is not measured
  there.
- GitHub Copilot is not supported.

## What the setup asks

1. **Where.** This project, or **Everything on this computer**.
2. **Who it is for.** Just you, or everyone who works on the project with Claude Code.
3. **Which files are private.** **Block** or **Track** for each. The defaults are `.env*`, `*.env`, `.npmrc`, `secrets/`,
   `.ssh/` and `id_rsa*`, and you can add your own.

Nothing is written until you finish. The last page lists the private files agentwhy found your AI had already read. You can
change who it is for and which files are private later in Settings.

For a project you set up on the page, hiding keys is on. One switch in Settings turns it off:
[keys in the chat](reference.md#keys-in-the-chat).

### Everything on this computer

Some private files belong to no project. With this choice, agentwhy can refuse the obvious tries at your SSH keys and your
Amazon Web Services, Microsoft Azure, Google Cloud, GitHub, Kubernetes and Docker logins in every project, in Claude Code
and Codex. Claude Code's terminal on a Mac is where I measured it. Codex, VS Code, the desktop apps and Windows are not
measured yet. The page may offer other places too, and those are not measured yet either.

In a terminal, `npx @agentwhy/cli protect "~/.ssh/**"` does the same for one place: [`protect`](reference.md#protect).

## Set it up from the terminal instead

`npx @agentwhy/cli init` asks who the setup is for, what agentwhy should do and which files to add. It asks before
it writes anything to your settings, and *Show me the exact JSON* shows you the exact lines first. `npx @agentwhy/cli init --remove` takes them out. Every flag: [`init`](reference.md#init).
