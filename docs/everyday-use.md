# Everyday use

You set agentwhy up once. After that you don't run it by hand. In Claude Code and Codex it checks shell commands before your
AI runs them, and at the end of a reply it tells you in the chat what it found. For the files you block it stops the obvious
tries, not all of them: [what it does not do](reference.md#what-it-does-not-do).

## What it says in the chat

In each conversation, the first reply with nothing to report says it is keeping watch. After that it speaks up only when
it has something to say. These are its own words:

```
✓ So far your AI hasn't opened any private files. I'm keeping watch. To see my page, write "open agentwhy".

I keep watch over your private files. I kept your AI from reading one of them — nothing to do. Details: write "open agentwhy"

I keep watch over your private files. A key from one of them is now in this conversation — change it. Details: write "open agentwhy"
```

The first line says what agentwhy has seen so far. It can miss a read: [what it finds and what it misses](detection.md).

Claude Code and Codex say it in the chat, where you are already looking. When the block stopped your AI itself, agentwhy
also asks it to tell you so, in its own words. In GitHub Copilot, once you turn blocking on, a blocked file is refused too,
but agentwhy says nothing in its chat. On a Mac you can also get a system notification: [`notify`](reference.md#notify).

## Open the page

Write `open agentwhy` in Claude Code or Codex. The page opens in your browser, and your AI gives you its address.
[Where it works](reference.md#opening-the-page-again).

The page holds the whole story when you want it: every conversation agentwhy could read, step by step, helper agents
included. [The pages, in pictures](reference.md#the-pages-in-pictures).

## Update

Write `update agentwhy`. The newest agentwhy opens, and **Update** on its page moves your project to it. The phrase does not
work on Windows yet: there, run `npx @agentwhy/cli@latest` in your project and press **Update**. If a release from before
the phrase set your project up, paste the sentence for your AI again: it is under [Start](../README.md#start), in *Rather
not type the command?* [What it runs](reference.md#updating-agentwhy).

## Ask in your own words

With the [plugin](install.md#claude-code-plugin) in Claude Code, you can ask your AI: *is everything okay?*, *which
conversations had something to fix?*, *how many times did you open which file?* The answer is a card in the chat, drawn by
agentwhy from its own records, and your AI adds a sentence. Codex's desktop app shows the card too, once its switch in
Settings is on. [What you can ask](reference.md#asking-in-your-own-words).

## When a key got out

Here is how a key gets out on an ordinary afternoon, on a made-up project:

```
You        The AI chat in my app stopped answering. Find out why.
Your AI    On it. (It starts a helper: a second AI that works on one task, out of your sight.)
Helper     Found the AI key in the file with your API keys: example-9f2a…c41. Sending it back.
Your AI    That key doesn't match the one in your AI account. That's why the chat stopped.
```

The key is now in your saved chat and with the AI company. Anyone who gets a working key can use it on your account, and you pay.

If agentwhy found it, open the conversation on its page. It names the file, and **Fix it** walks you through the rest: create a new key at
the service, put it where the old one was, delete the old one, and mark the file done. Choose **Block it** or **Track it**
for next time. Don't paste the new key into your AI.

agentwhy can't take a file back. If it was a customer list or a contract, the report can tell you which file it was, so you
know what you are dealing with.
