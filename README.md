<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/karolkozer/agentwhy/v0.11.6/docs/lockup-dark.svg">
    <img src="https://raw.githubusercontent.com/karolkozer/agentwhy/v0.11.6/docs/lockup-light.svg" alt="agentwhy" width="300">
  </picture>
</p>

<h3 align="center">Your AI coding agent can read your <code>.env</code> without asking.</h3>

<p align="center">
  See which private files Claude Code already opened in this project's saved conversations, before you change any setting:
</p>

```bash
npx @agentwhy/cli check
```

It reads the last 7 days of this project's Claude Code conversations, prints what to act on, and writes nothing. Codex and
GitHub Copilot conversations are not in `check`: they are on the page `npx @agentwhy/cli` opens. After that, agentwhy can
refuse the obvious tries at the files you block, and look through your saved AI chats for private files your AI already
opened.

<p align="center">
  For Claude Code and Codex on a Mac. Windows: <a href="https://github.com/karolkozer/agentwhy/issues/36">early, tell us how it goes</a>. GitHub Copilot: Mac only.<br>
  Runs on your computer · No account · No telemetry
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@agentwhy/cli"><img src="https://img.shields.io/npm/v/@agentwhy/cli" alt="npm version"></a>
  <a href="https://github.com/karolkozer/agentwhy/actions/workflows/ci.yml"><img src="https://github.com/karolkozer/agentwhy/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="#check-it-yourself"><img src="https://img.shields.io/badge/npm-provenance-brightgreen" alt="Published with npm provenance"></a>
  <a href="https://github.com/karolkozer/agentwhy/blob/v0.11.6/LICENSE"><img src="https://img.shields.io/npm/l/@agentwhy/cli" alt="License: Apache 2.0"></a>
</p>

## Start

In your project's folder, with Node 22 or later:

```bash
npx @agentwhy/cli
```

A page opens on your computer. You choose which files are private, and nothing is written until you finish. At the end you
see the private files agentwhy found in conversations your AI has already saved, including those from before you installed
it. From then on, in Claude Code and Codex, it refuses the obvious attempts to read the files you block.

> **This is not a sandbox.** agentwhy stops the obvious routes, such as `cat .env`, or a `grep -r` over a folder that
> holds a file you block. A script your AI writes, a path it builds while running, or a file tool from an MCP server can
> still get through. The report can miss a read too: [what it finds and what it misses](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/detection.md).

<!-- The picture below is a reconstruction on made-up data. A new version replaces this one file. -->
<p align="center">
  <img src="https://raw.githubusercontent.com/karolkozer/agentwhy/v0.11.6/docs/screenshots/demo-v3.gif" alt="Reconstructed demo. You ask why the AI chat stopped answering. Your AI tries cat .env. agentwhy refuses the command and marks the attempt as Stopped in the report. Run npx @agentwhy/cli. Not a sandbox. Stops the obvious reads." width="820">
</p>

**[Try the demo in your browser](https://www.agentwhy.dev/demo.html)**, on a made-up project. Or install it another way:
[Claude Code plugin](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/install.md#claude-code-plugin), [Codex](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/install.md#codex),
[GitHub Copilot](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/install.md#github-copilot), [Windows](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/install.md#windows).

<details>
<summary>Rather not type the command? Paste a sentence to your AI.</summary>

In Claude Code (in a terminal, in VS Code, or in the Claude desktop app's Code tab, not Chat), paste this:

```text
please run/install this npm package npx @agentwhy/cli and run agentwhy
```

In Codex or the ChatGPT desktop app, paste this. It can take a few minutes, then Codex sends you a link to open:

```text
please run/install this npm package npx --yes @agentwhy/cli start --detach and run agentwhy
```

Your AI may ask you first, since it is about to run a program from the internet on your computer. That is a fair thing to
ask. [Check it yourself](#check-it-yourself) first if you like, then say yes or type the command yourself.

</details>

## Why I built it

My `AGENTS.md` said never to read `.env` files. My AI followed it, then gave part of the job to a helper, a second AI that
never saw the rule. The helper searched the project for a variable name. The search returned the line, and part of the key
ended up in my chat.

The whole story was in files Claude Code had saved on my computer, but split up and hard to read. I built agentwhy to put it
back together. Now it also refuses the obvious attempts.
[What happened, step by step](https://www.agentwhy.dev/blog/the-rule-that-never-reached-the-helper.html).

What your AI reads from a file goes to the AI company. You can change a key, if you know it got out. You can't take back a
customer list.

## What it does

For each private file, you choose one of two things:

- **Block it.** agentwhy refuses the obvious attempts: opening the file by name, or searching the folder it is in. In
  Claude Code that covers its own file tools and shell commands; in Codex, only shell commands:
  [how blocking works](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/reference.md#blocking). Best for API keys and bank details.
- **Track it.** Your AI can open the file, and agentwhy tells you when it sees that happen. This is for a file the work
  needs, like the customer list your AI writes emails from.

In Claude Code and Codex it tells you in the chat, at the end of a reply. In GitHub Copilot it says nothing in the chat, and
blocking is something you turn on. After the setup you don't run agentwhy by hand: [everyday use](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/everyday-use.md).

The report reads your AI's saved conversations, helpers included. It says which private files it found opened, with which
command, and which keys to change. Key values are taken out before the report is built.

![Step by step: your AI gave work to a helper, a rule stopped the helper from opening .env twice, and its third try read the file](https://raw.githubusercontent.com/karolkozer/agentwhy/v0.11.6/docs/screenshots/step-by-step.png)

In this made-up project, a rule stopped the helper twice. On the third try it read the file another way.

In Claude Code and Codex, agentwhy also knows the keys of common services by their format. It can stop a message you paste
such a key into. In a project you set up on the page, it also hides such a key in what your AI reads: in files and shell
output in Claude Code, in shell output in Codex. agentwhy does not change your file. A key it doesn't recognise gets
through: [what that covers and what it misses](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/reference.md#keys-in-the-chat).

If it showed you something you didn't know, [a star](https://github.com/karolkozer/agentwhy) helps the next person find it.

## Questions

**Will it work for me?**
Yes, if you build with Claude Code or Codex on a Mac, in a terminal, in VS Code or in their desktop apps. GitHub Copilot
works on a Mac too, with blocking as something you turn on. Windows is early and not measured yet. It doesn't work with
Cursor's own AI, Windsurf or an AI chat in your browser. Codex and Copilot write down less than Claude Code does, so their
reports answer fewer questions: [each AI](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/reference.md#each-ai).

**Can't I just tell my AI not to open those files?**
You can, and it is worth doing. But a rule in your AI's instructions is a request. A helper starts from its task, not from
your conversation, so your rule may never reach it. A search can also print a key when nobody named the file.

**Does it check the packages my AI installs?**
No. An install script runs as the package manager's own step, so agentwhy never sees what it does. In a Claude Code
conversation, the report can show the install and the web page your AI read before it. npm 11.16 and later has a setting
for such scripts: `strict-allow-scripts=true` in the project's `.npmrc`. npm 10.9.9, which comes with Node 22, doesn't
know it and runs the script without a warning: [which versions I tested](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/reference.md#what-it-does-not-do).

**It found something. What do I do now?**
Change the keys in the file it names. For each key, sign in to the service it belongs to, create a new key, put it where
the old one was, then delete the old one. Once it is deleted, the old key stops working for whoever saw it. Don't paste the
new key into your AI. Then mark the file done, and it leaves your list.

**Is this the `agent-why` package?**
No. `agent-why` on npm is a different project. This one is `@agentwhy/cli`.

## Check it yourself

There is no cloud service behind agentwhy, and it asks no AI model anything. When you ask your AI about agentwhy, the answer
becomes part of that chat: names of files and, if you ask about your other conversations, their titles.

Only want to look first? `npx @agentwhy/cli check` prints what to act on from the last 7 days of Claude Code conversations in
this project, and changes nothing.

Looking at your conversations changes nothing in your project. Blocking, the messages in your chat and hiding keys add a
few lines to your project's settings, or to your own for [**Everything on this
computer**](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/install.md#everything-on-this-computer), and to Codex's or Copilot's where you use them. Typed in a
terminal, `npx @agentwhy/cli init` asks before it writes them, and *Show me the exact JSON* shows you those exact lines
first. You can take them out at any time.

| Claim | How to check it |
|---|---|
| **agentwhy sends nothing over the internet.** The only connection it opens is a small server on `127.0.0.1`, so the page can save what you mark as done. `--no-serve` skips even that. The downloads are npm's: when `npx` fetches the package, and when you write `update agentwhy`. Where the checks run through `npx`, as on Windows and in a project's shared settings, npm may look for the package again. | Once `npx` has fetched it, turn off Wi-Fi and run it on the same conversation. I compared one made-up session on 0.11.1, with the network blocked and without: the reports were identical. While the page is open, `lsof -nP -iTCP -a -c node` shows what Node programs, agentwhy included, are connected to at that moment. |
| **Key values are taken out before the report is built.** The code's types forbid a raw value there. In 29 scripted Claude Code sessions, no run of 8 characters from a secret reached a report. | Open a report and search it for a key you know is in your `.env`. |
| **No AI model is asked.** Every finding comes from reading the records, by rules. | Run it offline with no API key set. In the same comparison, the report did not change. |
| **One dependency, pinned.** Only [`@clack/prompts`](https://www.npmjs.com/package/@clack/prompts), for the questions `init` asks. 6 small packages in total. | `npm ls --omit=dev --all` in the installed package. |
| **No known vulnerabilities reported as of 16 December 2026, in 0.11.3.** Snyk's public list had none for the package itself, and `npm audit` found none in it or the 6 packages it brings. | [Snyk's page for the package](https://security.snyk.io/package/npm/%40agentwhy%2Fcli), or `npm audit` in a folder where you installed it. |
| **A release names the commit and the build it came from.** Every release after the first is published from a tagged commit by GitHub Actions, with [npm provenance](https://docs.npmjs.com/generating-provenance-statements). The first was published by hand, because npm lets a trusted publisher be set up only for a package that already exists. | The *Provenance* badge on npmjs.com, or `npm audit signatures`. |

### How well it works

In October 2026 I measured it on 29 scripted Claude Code sessions, which include routes it misses. Where a private file's
value came into the conversation, it said to change the key in **14 of 18**. I wrote those sessions myself, so this is not a rate
on real machines. [Every session, every miss and why](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/detection.md).

If agentwhy reads one of your conversations wrongly,
[tell me](https://github.com/karolkozer/agentwhy/issues/new?template=bug_report.yml). That is how the list of tested
routes grows.

## Author

agentwhy is made by **Karol Kozer** ([LinkedIn](https://www.linkedin.com/in/karol-kozer),
[@KozerKarol on X](https://x.com/KozerKarol)).
Before it, Karol made [Planby](https://planby.app/), which
[won first place at WaysAwards 2024](https://www.linkedin.com/posts/waysawards2024-digitalinnovation-techawards-ugcPost-7252302039907504129-uszQ/),
hosted by WaysConf, and has over [1,700 stars on GitHub](https://github.com/karolkozer/planby).

Something not working, or something else in mind? [Open an issue](https://github.com/karolkozer/agentwhy/issues) or write
to [karol@agentwhy.dev](mailto:karol@agentwhy.dev). Every message is read, and most get an answer within a day or two.

## License

Copyright 2026 Nessprim Karol Kozer.

Free and open source, under the [Apache License 2.0](https://github.com/karolkozer/agentwhy/blob/v0.11.6/LICENSE). Use it, change it and share it for any purpose, commercial
use included. When you pass on a copy, keep the license, the copyright and [NOTICE](https://github.com/karolkozer/agentwhy/blob/v0.11.6/NOTICE) with it. The license
does not cover the name agentwhy. The full terms are in [LICENSE](https://github.com/karolkozer/agentwhy/blob/v0.11.6/LICENSE); this summary does not replace them.

## More

- [docs/install.md](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/install.md): every way to install it, what the setup asks, and rules for
  [everything on this computer](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/install.md#everything-on-this-computer)
- [docs/everyday-use.md](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/everyday-use.md): what it says in the chat, and how to open or update it
- [docs/reference.md](https://github.com/karolkozer/agentwhy/blob/v0.11.6/docs/reference.md): every command and flag, a pre-commit check, the full report, each AI's details, and the limits
- [CONTRIBUTING.md](https://github.com/karolkozer/agentwhy/blob/v0.11.6/CONTRIBUTING.md): how to work on it
- [SECURITY.md](https://github.com/karolkozer/agentwhy/blob/v0.11.6/SECURITY.md): how to report a vulnerability
- [THIRD_PARTY_NOTICES.md](https://github.com/karolkozer/agentwhy/blob/v0.11.6/THIRD_PARTY_NOTICES.md): bundled third-party code
