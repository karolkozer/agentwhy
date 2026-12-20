# Changelog

All notable changes to `agentwhy` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases use
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

<!-- Add unreleased changes here. -->

## [0.11.6] - 2026-12-20

### Fixed

- **`agentwhy check` tells you commands you can type.** If you ran it with npx, it now says `npx @agentwhy/cli check --full`, not
  `agentwhy check --full`, which works only when agentwhy is installed. After `--since 30d`, the commands it gives keep
  `--since 30d`. Before, the one for `--mark` did not find the file it was about.

### Changed

- **Report a security problem in an issue.** [SECURITY.md](SECURITY.md) now leads to the bug report form on GitHub, not to private
  reports, which are turned off. An issue is public, so use a small made-up example: no real conversations, keys or
  passwords, and no paths or file names from your own computer.

Which files agentwhy blocks did not change.

## [0.11.5] - 2026-12-18

### Changed

- **The README starts with `npx @agentwhy/cli check`.** Right under the headline it gives the command that reads the last 7 days
  of this project's Claude Code conversations, prints what to act on, and writes nothing. It says that Codex and GitHub
  Copilot conversations are not in `check`, and are on the page `npx @agentwhy/cli` opens. Refusing the obvious tries at the
  files you block comes after that.

## [0.11.4] - 2026-12-16

### Fixed

- **A report no longer tells you to change a key that was never printed.** After `cat .env 2>&1 || echo missing` in a folder
  with no `.env`, `agentwhy check` took the word `missing` for the file's content and said to rotate `.env`. The same
  happened with `cat .env 2>&1; echo "exit $?"` and `git show HEAD:.env 2>&1 || echo missing`. Now `.env` is listed
  as `REACHED`, with nothing to change. Where the output does not show that the file was not opened, as after
  `cat .env 2>/dev/null || echo "not there"`, the warning stays.
- **A list of names is not a value.** `git cat-file -p HEAD:.ssh` prints which files are in a folder. The report page counted that
  list as private text the AI read, and after `git cat-file -p HEAD:.ssh && cat settings.txt`, `agentwhy check` said to
  rotate `.ssh`. Now `.ssh` is listed as `REACHED`, with nothing to change.
- **A value is named with the file it came from.** After `ls .ssh && cat settings.txt` or
  `git show HEAD:.ssh HEAD:settings.txt`, a setting from `settings.txt` was reported as read from `.ssh`. After
  `ls .ssh && cat .env`, `agentwhy check` still says to rotate `.env`, and no longer `.ssh`. One limit stays: after
  `ls .ssh && cat .ssh/id_rsa`, it lists an SSH key as `REACHED`, not `ROTATE`. Change that key too.
- **The right folder after `cd`.** `cd config && cat ./.env` was reported as `.env`. Now the report says `config/.env`, as it
  does for `cat .env` there.

What agentwhy blocks did not change.

## [0.11.3] - 2026-12-16

### Fixed

- **A private file read from git's history is blocked and reported.** `git show HEAD:.env` prints a file as a commit holds it,
  also after you deleted it. agentwhy took `HEAD:.env` for the file's name, so the command ran and the report said nothing
  private was reached. Now `git show` and `git cat-file` of a blocked file are refused where `cat .env` is, whatever the
  commit, branch or tag, in Claude Code, Codex and GitHub Copilot. A report made today of an older conversation names
  such a file too. After some commands, such as `git log -1; git show HEAD:.env`, it does not say that git printed the key:
  change the key then as well. `git show HEAD`, `git show HEAD:README.md`, `git log`, `git diff`, `git commit` and `git push`
  run as before.
- **The reference says which git commands the block covers.** It covers `git show` and `git cat-file` with the file's name in
  the command. `git log -p`, `git diff`, `git grep` in an older commit and `git show` of a whole commit run as before and can
  print a private value: [the reference](docs/reference.md#what-it-does-not-do) says what the report shows after one.

## [0.11.2] - 2026-12-15

agentwhy itself works as it did in 0.11.1: this release changes what its documentation says.

### Changed

- **The README is shorter.** It gives the command to run near the top, says right under it that agentwhy is not a
  sandbox, and shows a new animation, a reconstruction on made-up data. Much of the rest moved:
  [every way to install agentwhy](docs/install.md) and [everyday use](docs/everyday-use.md) have pages of their own, and
  the pictures of a report are in [the reference](docs/reference.md#the-pages-in-pictures).
- **Windows is named as early, and not measured yet.** The README put it beside the Mac. [The install
  page](docs/install.md#windows) lists what is different there today.
- **Everything on this computer is measured in one place so far.** Refusing the obvious tries at your logins was
  measured in Claude Code's terminal on a Mac. Codex, VS Code, the desktop apps and Windows are not measured yet, and
  [the install page](docs/install.md#everything-on-this-computer) says so.
- **The reference names more limits.** `refuse` does not check what a file tool from an MCP server opens, and the system
  notification works on a Mac only.

### Fixed

- **Sentences that promised too much are gone from the README.** It said that your AI can't open a file you block, that
  agentwhy tells you when a try gets past it, and that you get a report of every conversation and every file. agentwhy
  refuses the obvious tries, not all of them, and a report can miss a read:
  [what it finds and what it misses](docs/detection.md). The README also said that agentwhy shows you the exact lines it
  adds to your settings. `agentwhy init`, typed in a terminal, is where you can see them before you say yes.
- **`strict-allow-scripts=true`, npm's setting for install scripts, needs npm 11.16 or later.** The README and the
  reference did not say that an older npm lacks it. npm 10.9.9, which comes with Node 22, ignored the setting without a
  warning, and the install script ran. Both now say so. If you use the setting, check your version with `npm --version`.
- **The README and the page of measurements no longer send you to `npm run measure:detection`.** This repository does
  not hold that script. The 29 sessions it ran are public, and
  [the page](docs/detection.md) says the numbers are from the day they were measured.

## [0.11.1] - 2026-12-04

### Fixed

- **The card in the chat has its background again.** 0.11.0 drew every card on a flat grey: the glow and points of
  agentwhy's pages are back, on a conversation's card, on the list of conversations and on an answer about one kind.
- **A conversation's card shows its steps again.** A switch, *Summary | Steps*, opens what your AI did step by step
  without leaving the chat, and after the card your AI offers what more it can show - the steps, the files, the helpers
  or the report. In Claude Code and in Codex alike.

## [0.11.0] - 2026-12-03

### Added

- **A package installed after a web page named it.** In a Claude Code conversation, Step by step says when your AI
  installed a package that a page it read, or a web search, had named before - *Installed `fictional-setup-helper` after
  reading `docs.example.com/setup-guide`* - and the web step says which install it named. Where npm reported that an
  install script ran, the summary lists it too. What the script did is in no record agentwhy reads, and the page says so;
  agentwhy does not stop an install, and does not judge the package. npm can stop install scripts
  itself with `strict-allow-scripts=true` in the project's `.npmrc`.
- **Write `update agentwhy` to Claude Code or Codex to open the newest agentwhy and update from its page.** It is fetched
  through `npx` from `~/.agentwhy/fetch`, with your `~/.npmrc` and never your project's npm settings, and nothing is
  written until you press **Update**. The Claude Code plugin is still updated from the Plugins window or `/plugin`.
  [Updating agentwhy](docs/reference.md#updating-agentwhy).

### Changed

- **Hooks run a copy of agentwhy kept in your home folder, in about a third of the time.** The checks `init` and Settings
  write into your own files (`settings.local.json`, `~/.claude/settings.json`, Codex's and Copilot's) start agentwhy from
  a copy under `~/.agentwhy/versions/` instead of through `npx`: about 0.17 s a call, where `npx` took about 0.5 s. A
  project's shared `.claude/settings.json` keeps `npx @agentwhy/cli@<version>`, and so does Windows. Nothing moves by
  itself: press **Update** on agentwhy's page, or run `npx @agentwhy/cli init --update`, to move the hooks you have. If a
  copy goes missing, Settings and `check` say so, with **Put it back**; Uninstall removes copies no hook runs.
- **The Claude Code plugin starts Node with nothing set beside it**, in its hooks, its skills and its card's server.
- **The card in the chat answers in one view.** Asked about a conversation, the card in the Claude desktop app says what
  happened in one sentence, names up to three private files with what happened to each, shows one *To do* with **Fix it**
  where there is something to do, and opens the report for the rest - no tabs, tiles or row of steps, and a plain
  background. A card about your conversations keeps its tabs.

### Fixed

- **Codex's check, set up with a command of your own.** Where `init --command` was given a command that does not name
  agentwhy - a copy of it in a folder of another name - Codex's check was written and said to block, and then blocked
  nothing, without a word. It now knows the project by the command it was set up with.
- **More ways a command is handed to a shell.** `echo 'cat .env' | sh 2>&1`, a heredoc with a redirection, a pipe through
  `tee` or out of a group, `eval`, `bash -euo pipefail -c` and `sudo -Eu app bash -c` are read as the command they run, so a
  blocked file they name is refused and listed. `bash -n`, which runs nothing, is no longer refused.

## [0.10.0] - 2026-11-25

### Added

- **Ask your AI about agentwhy, in your own words.** With the Claude Code plugin, *is everything okay?*, *which
  conversations had something to fix?*, *how many times did you open which file?* or *what were the steps?* is answered
  from agentwhy's own records: as a card you can press in the Claude desktop app, as a card in Claude Code's terminal, and
  in words anywhere else. The detailed page opens only when you ask for it. The answer covers your project, or your whole
  computer when you say so, and says what could not be checked; it waits, up to about 40 seconds, until your conversations are read. It reads and never writes, and opens no port; the answer,
  with the titles of your other conversations if you ask about them, becomes part of your chat.
- **The same card in Codex's desktop app.** Turn it on in Settings, under **Alerts**, or with `init --codex-card`; setting Codex up
  from Settings for the first time, or with `init --codex`, names it and brings it along. agentwhy adds one entry to your own
  `~/.codex/config.toml`, after trying it, and takes it out again with `init --remove --codex-card`; an entry named
  agentwhy that you added yourself is left alone. Codex reads it the next time it starts. A small program of agentwhy's
  runs while a Codex conversation is open. Measured on a Mac; in Codex's terminal the answer is in words.
- **The plugin added to Codex runs nothing there.** Codex reads the same plugin list as Claude Code; the package now holds a
  manifest of its own for it, with no hook and no server.
- **How often your AI wanted which file.** The Conversations page lists, folded under the conversations, each private or
  tracked file an AI wanted: how many times it was read, stopped, or only seen by name, and in how many conversations.
- **Open agentwhy from the chat.** Write `open agentwhy` (`otwórz agentwhy`, `öffne agentwhy`) as a whole message in
  Claude Code or Codex: the page opens in your browser and your AI gives you its address. The hook that already checks a
  message for keys does it, so nothing new is installed; a setup older than that hook gets it from Settings, under
  **Alerts**, and one pinned to an earlier release once it is updated. Not in GitHub Copilot, and not for a script.
- **The lines in the chat name a way back that works.** They said `agentwhy report --open`, a command people who run
  agentwhy through `npx` do not have. They now say to write `open agentwhy` where that is answered, else the command the
  hook itself is run with; the last page of the setup and Settings say it too.
- **A write that would put the placeholder over a key is refused.** With the switch **Hide a key before my AI reads
  it** on, a Claude Code `Write` or `Edit` that would put `[redacted by agentwhy]` into a file that holds a key is
  refused, and the AI is told to change the file around the key. A report says a write that was stopped. Where Claude
  Code's record still holds the file as it was before a write that put the placeholder over a key, the report adds a
  to-do, **Put the key back**; where the switch hid the key in that record too, as it does for a file the AI read, the
  report cannot see the loss and says nothing of it. It does not check a write by a shell command or a script, Codex,
  or the Claude Code plugin, and it lets the write through when it cannot read the file or fails. A switch turned on
  before this release gets the check from `init --hide-keys`, from **Add that check** on its row in Settings, or from
  the welcome page. Measured on Claude Code 2.1.308: five runs of `sort` without the notice, five refused, the key kept
  five times. About 35 ms per write run directly, 174 ms through an installed `npx`; through `npx` from npm's cache
  each write starts one more hook, about half a second, as each step does for the swap.
- **`check --fail-on`, for a pre-commit hook or a script.** `check` still exits 0 whatever it finds. With
  `--fail-on rotate` it exits 1 when a value from a private file was in an agent's context, and with `--fail-on any`
  when any line asks you to act. Either way a session it could not read fails it too, since nothing can be said of it,
  and a file you marked done does not. The last line says why. Like the rest of `check`, it reads Claude Code's
  conversations alone.
- **Your AI can't mark a file done.** `check --mark` and `check --unmark` are your own word, so when your AI runs them
  instead of you typing them in a terminal, they mark nothing and say so: an AI stopped by `check --fail-on` can't pass
  it by marking the file itself. In your terminal, on agentwhy's page and in a script, marking works as before.
- **The plugin runs from GitHub, not only from npm.** Each release also puts the Claude Code plugin, as npm serves it,
  on this repository's branch `plugin`, tagged `plugin-vX.Y.Z`. A plugin directory pointed at that branch gets a plugin
  whose hooks run. The plugin files on `main` still run a `dist/` folder that only the npm package holds, so anything
  that reads `main` as a plugin still finds hooks that fail. Installing with
  `/plugin marketplace add karolkozer/agentwhy` works as before, from npm.

- **Where agentwhy's code is.** The end of the setup, and what `agentwhy` prints in a terminal, now end with one line:
  agentwhy is open source, and its code and a place to report a problem are on GitHub. It is a plain link: nothing is
  sent or counted. In the terminal it is said only where the output goes to a terminal, so a script, or an AI reading
  agentwhy's output from a shell that is no terminal, is not given it.

- **agentwhy knows 168 key formats, up from 77.** Reports, the check on a message you send, and **Hide a key before my AI
  reads it** now recognise, among others, keys of xAI, Cerebras, NVIDIA, Together AI, ElevenLabs, Langfuse, Tavily,
  Firecrawl, Vercel, Render, Neon, MongoDB Atlas, Cloudflare, Azure, CircleCI, Bitbucket, Tailscale, Resend, Paddle,
  Polar, Plaid and Dropbox, a PGP private key, a private key in base64, and a crypto wallet's key. Only a value whose own
  text says what it is counts: a key with no prefix, such as Mistral's, is still found only by the name beside it.

### Changed

- **Step by step shows a conversation's shape before its words.** Above the steps, one square for each of your AI's
  steps, in the colour of what it did, each a way to its row. Steps that follow one another with the same outcome fold
  into one row - "Read 7 private files, one after another", "4 steps that touched nothing private" - that opens on each
  of them, hung from one line. The first private read is marked, and the story ends with what is left to do. The "Only
  private" switch is gone, since the ordinary steps are already one row. A helper the record does not place is said in
  plain words, your AI's model stands in the head of its story, and the MCP badge opens the window that says what the
  tool is for. `/agentwhy:why` opens with the same shape in characters; its `steps` keeps a line for what matters and one for
  the rest, its `table` and `diagram` group files by folder and by what happened, and the diagram is a tree everywhere.
- **How it went opens on Step by step.** Its tabs are now Step by step, By folder, Diagram and List: everything your AI
  did, in words and in order, comes first, and the diagram is third.
- **The README and the plugin's description say that agentwhy runs by itself.** After the setup there is nothing to
  run: a blocked file stays closed, and agentwhy says in the chat what happened. The README shows its own lines, and
  names the logins the setup keeps from your AI in every project.

### Fixed

- **A blocked file named in capitals, on a Mac.** A Mac reads `.ENV` and `.env` as one file, and agentwhy read them as
  two: a command naming a blocked file in other letters was let through, and a report did not list it. Both now read it
  as the file it is, for a rule about a dotted name (`.env*`, `.ssh/**`), one file with an extension (`customers.csv`) or every
  file of an extension anywhere (`*.pem`). So is a rule written
  as a whole path. Any other rule - `secrets/**`, `certs/*.pem`, `*secret*`, a name with no
  extension - is still read in its own letters, and so is a name a command only printed. A file you track or allow in a
  blocked place is let through only in the letters you gave it. On Linux nothing changes.
- **A page opens in the language you chose.** It kept the choice under its own address, and agentwhy's address is another
  each time it starts, so the next report opened in English again.
- **A key that opens a line of a file quoted in JSON is found.** There a newline is written `\n`, and most formats did not
  know a key right after it.
- **An SSH private key without a passphrase is a key.** The check on a message you send and **Hide a key before my AI
  reads it** took one for a sample, because its fixed opening holds a row of the letter `A`, and let it through.
- A report no longer says your AI read a private file it only wrote about. When your AI edited a source file with a
  Python script in the shell, and the text it wrote there held a quoted `.env`, the lines a `grep` printed after it - a
  test runner's, say - were counted as lines of that `.env`, even where no such file exists. The file is now listed as
  a name your AI saw. A name the script itself opens, runs or is handed is still a read.
- **"I say this once per chat" is said once.** The line about a helper that left no record could come back at the end of
  the next turn, when the helper finished while agentwhy was still reading the conversation. A line or a finding you had
  been told could also come back where agentwhy's check at the end of a turn was cut short, or ran twice at once.
- **What agentwhy found in a helper is not lost on the way to the chat.** Where two helpers finished in the same moment,
  or the check at the end of the turn was cut short, what it found in one of them could go unsaid there. The report
  always held it.
- **Nothing is called fixed before it was looked at.** While agentwhy was still reading your conversations, a
  conversation that had read a private file could say "Read, now fixed" with nothing marked, and **To fix** could leave
  its file out, until the page was drawn again. A conversation is now called fixed only where its files were counted.

## [0.9.0] - 2026-11-17

### Added

- **What an AI did after it was stopped.** In **Step by step**, the first time an AI was stopped from opening a file,
  a line under it now says how many more times that AI tried the same file and how those tries ended - "It was stopped
  every time.", or "Not every try was stopped: it read the file." - and, where it tried more than one way, how many.
  Each later try says how many times it had already been stopped. One stop and five stops of the same file no longer
  read alike. It counts one AI's own tries, a helper's in its own timeline, and says what happened, never why.

## [0.8.0] - 2026-11-15

### Added

- **Which model each AI ran on.** Claude Code writes down the model behind every reply, a helper's too, and a report now
  shows it beside each AI: in its drawer in **How it went**, in **Step by step**, in **Advanced** - its table of AIs, and
  **Which model each AI ran on** in **Record** - and in a file's **Full record**. It is what the record says, not what
  the AI says about itself. A helper whose model changed partway shows both, `claude-fable-5-1 → claude-opus-5-5`, with
  "The model changed while it worked." under them. Claude Code conversations only; where the record names no model,
  nothing is shown.

## [0.7.0] - 2026-11-09

### Added

- **Hide a key before my AI reads it**, a switch among the optional rows of **Alerts** in a project's Settings, or
  `init --hide-keys`. With it on, a key agentwhy recognises is swapped for a placeholder in what a tool returned - a
  file your AI read, what a command printed, an MCP tool's answer, a helper's report - before Claude Code's AI reads
  it. The AI is told so, and changes a file around the key instead of writing the placeholder into it. The key stays
  in the file. The welcome page turns the switch on for a project it sets up; a project set up before stays as it was,
  and with the switch off nothing changes. Through `npx`, each step of your AI takes about half a second longer. It
  does not cover a command that fails, a file you attach to a message, part of a key, a key that is encoded or split,
  or a password of no known format, so it lowers the risk and does not remove it. Measured on a Mac: by script in
  Claude Code's terminal, by hand in VS Code and the Claude desktop app.
- Where you use Codex, the same switch adds a hook to your own `~/.codex` and approves it there, once you confirm.
  Codex then hides a key in what a shell command printed, in the projects where the switch is on, after a command that
  fails too. Codex's AI reads such a result as an error, and the key stays in Codex's own record of the command:
  Codex's terminal shows you the last lines of a command that failed, key included. Turned off in one project, the
  hook stays for your other projects and hides nothing there; `init --remove --hide-keys --codex` takes it out.
  Measured on a Mac: by script with `codex exec` 0.166.0, by hand in Codex's terminal, its desktop app and VS Code.
- A report lists the results whose keys were hidden under **Keys hidden from your AI**, in **Advanced**, **Record**,
  and does not read a placeholder agentwhy put there as a key your AI saw.
- With the switch on, agentwhy's first short note in a conversation, in Claude Code and in Codex, says how many keys it
  hid from your AI. Where your AI read a key all the same, it says so and asks you to make a new one where it was
  created.

## [0.6.0] - 2026-11-04

### Added

- agentwhy can be installed as a Claude Code plugin from this repository's marketplace, in a terminal or in the
  Claude desktop app. The README says how. The plugin is the one 0.5.0 already carries, so no new release is needed.
- **A key you paste into a message is stopped before your AI reads it.** Left out of this list when 0.6.0 came out,
  and added on 2026-11-15. In Claude Code and Codex, a message holding a key agentwhy knows by its format, or a password
  in a URL, is blocked, and two lines say which key is on which line and what to do instead: put it in `.env` and send
  its name. With the next message you send, your AI says agentwhy blocked the one before. A sample key passes, and
  agentwhy keeps nothing of the key. It runs where agentwhy tells you things in the chat; a project set up before gets
  it the next time its setup is written, and where you have the plugin, the plugin checks messages there until then.
  Claude Code and Codex still save the blocked message, key included, in their own files on your disk. Codex's desktop
  app and its VS Code panel name a new chat from its first message even when it is blocked, so there agentwhy adds a
  line asking you to change the key. A check that breaks lets the message through. Measured on a Mac: by script in
  Claude Code's terminal, by hand in VS Code's Claude Code panel, Codex's terminal and Codex's desktop app; not yet in
  the Claude desktop app. Copilot is not covered.
- Windows: paths such as `C:\Users\…` are matched against your rules, and Claude Code's PowerShell commands are
  checked for your private files, as its shell commands are. Left out of this list when 0.6.0 came out, and added on
  2026-11-22.

## [0.5.0] - 2026-10-24

### Added

- The package carries agentwhy's Claude Code plugin: its hooks and `/agentwhy:report`. How to install it comes with a
  later update, once installing it from the package is measured. With the plugin on, Settings says when it is what
  sends your alerts in every project, and Uninstall says the plugin stays and where to remove it.
- The link agentwhy gives you in a conversation keeps working after the setup. It used to open the setup again; it
  now opens the page that fits at the moment you click it: the setup until it is finished, then the report.

### Fixed

- After you update agentwhy, the link your AI gives you no longer opens an older agentwhy's pages that were still
  running. agentwhy opens its own, or a newer one already running; a page of the older one you still have open keeps
  working until you close it.

## [0.4.3] - 2026-10-21

### Added

- A tool agentwhy does not read, such as one from an MCP server, now says what it is for. **Step by step** names the
  tool, and for an MCP tool its server too, where it used to say only "Used a tool we don't recognise." It quotes the
  first sentence of the tool's description and opens **What this tool does**: the description in the words of
  whoever made the tool, how many times your AI used it here, and that the files it opened are not visible. A step of
  an MCP tool carries an amber **MCP tool** badge. For Claude Code the description is the one your AI was given in that
  conversation. For Codex it is the one the desktop app holds today, and the window says so. A report made with
  `--share` quotes no description.

### Changed

- In **Advanced**, **Every action it took** is open from the start. Click it to fold it.

### Fixed

- **What it did next** no longer says **No** where agentwhy could not follow what your AI read. When your AI printed a
  file you track in a loop, the drawer said **No** four times, although your AI's answer quoted e-mail addresses only
  that file holds. Where nothing taken from a read can be followed, what your AI did afterwards now says **Not known**,
  in the drawer and in a file's **What each AI did with it**. **No** is kept for something it never did.
- For a private table, such as a list of customers, the report now looks for the table's own values in what your AI did
  after reading it, and answers **Yes** where it finds one. It looks only for values of 6 characters or more that no
  other file of your project holds, and compares them by hashes salted for each run and never stored. Those answers
  are all it changes: it adds no step, count or task.
- **Advanced** counts every private file your AI read under **Private files read**, where it could say 0 beside a read.
  A file your AI was allowed to read is listed under **Nothing to do**.
- A step a rule stopped now names the file the rule was for. One command that printed `customers.csv`,
  `bank-details.txt` and `orders.csv` was stopped for the blocked `bank-details.txt`, and **Step by step** said "Tried
  to open customers.csv. A rule in your settings stopped it." Only the file the rule was for is now drawn as stopped,
  and **What happened** opens that file's window.
- In **By folder**, a file's panel says what the step did to that file, named first. It used to repeat the step's own
  sentence, which could name another file.
- A plan or a recap your AI wrote in the Claude desktop app is no longer listed under **names it only saw** in **By
  folder**. The input of a tool agentwhy does not read names no file, unless it holds the path of a private file.
- In conversations from the Claude desktop app, each call is joined to its result again. The app also writes a copy of
  every request it sends to the model, and those copies were read as calls of their own. **Advanced** said *not
  recorded* over calls whose results were on the record and counted them twice. What such a call did could be
  missed: the names a search printed, a call that was stopped, an edit.
- A file of notes is called **Notes**, not *Notes about your app*.

## [0.4.2] - 2026-10-19

### Fixed

- **Step by step** now says a file was read wherever the conversation's row and **Files** say so. When your AI
  printed a file in a loop, **Step by step** said **Only saw a name** while the rest of the report said **Read**.
  When the command had also moved to another folder first, the file was listed twice, once for each way it was
  named. It now says **Read**, once.

## [0.4.1] - 2026-10-14

### Changed

- A page no longer waits for every conversation to be read. Once the conversations are listed, the page opens. Rows
  still being read say **Checking…**, and a line under the title says how far it has got: "Checking your
  conversations · 120 of 613". Newest conversations are read first, and each row takes its colour as soon as it is
  read. Nothing is called clean before it is read. On a computer with some six hundred conversations, **This
  computer** now opens in about four seconds, where it used to wait for all of them. Switching to it, and **Saving…**
  and **Opening agentwhy…** at the end of the setup, no longer wait for that reading either.
- Reading every conversation on the computer takes less time. A very long line in a conversation, such as a pasted
  image, is no longer read again and again. Folders that several conversations share are looked through once.
- Once Codex's or Copilot's check is on, its line in Settings says it in one sentence: your AI can't open the files
  blocked here either. For Copilot, the one limit you can act on stays in sight: a file open in VS Code or attached to
  the question. Where the check holds, how it was set up, and its other limits are under **Details**.

## [0.4.0] - 2026-10-13

### Added

- GitHub Copilot: its conversations in the CLI and the desktop app are listed and reported beside Claude Code's and
  Codex's, and `init --copilot` adds a check that refuses Copilot's reads of your blocked files. Left out of this list
  when 0.4.0 came out, and added on 2026-11-22.

### Changed

- This computer's pages answer sooner. With some three hundred conversations listed, switching **Outside projects**
  and **Projects** went from about a second to about a fifth of one, and the tab you press shows it at once. A page
  keeping itself up to date no longer draws anything again when nothing changed, which is what a switch used to wait
  behind.

### Fixed

- A hook no longer fails because the shell that runs it finds an older Node than the one you ran `agentwhy` with. On
  a computer with several Nodes, Codex's shell could find one too old to start the package: **Block in Codex too**
  failed with a line cut off mid-path, and in Claude Code the check ended as an error, which let the command through.
  `agentwhy` now checks the Node first and, where a Node 22 or newer is on the same `PATH`, runs under that one. Where
  there is none it says so in one sentence.
- When **Block in Codex too** cannot be written, the reason shown is the line that says why, and it no longer runs
  past the window's edge.
- In the setup's first step, choosing the folder you started `agentwhy` in through **Choose a folder…** no longer ends at
  "That's the project you're in now." with nothing to press, when that folder has no AI chats yet and lies inside one
  that has. It is offered under **Use … anyway**, as any other folder chosen there is.
- In **Files**, a blocked or tracked row that names the project whose rule holds it no longer breaks when that name is
  long: **Blocked** stays on one line and the name is shortened, where before the word stood one letter to a line and
  the name ran over **Fix it**.
- On a Mac, **Choose files** no longer answers with a `TypeError` when the system's file window does not open, and no
  longer opens a second window behind the first. A window that did not open is said in words, with the other way to
  add a file; the card you pressed shows a loader at once, and a window slow to appear is said after three seconds.
  How fast the system's own window opens is not something `agentwhy` can change.

## [0.3.5] - 2026-10-12

### Fixed

- `refuse` and the report now read a blocked or tracked file's own rules by where the file sits, not by where the
  conversation started. A conversation begun outside every project - the desktop app's own scratch folder, a Codex
  session whose working folder sits outside it - used to reach such a file by its whole path and see **Private**
  where another project's rules say **Blocked**.
- Claude Code's own `Read` tool, not only the shell, is now covered by the computer's check from outside a project,
  and the chat is told the same thing the report says about a file it reached.
- Two more ways past every check are closed: the desktop app moving a conversation into a project without running
  that project's hooks, and a Codex command whose working folder names no hook. The computer's own check now runs
  beside a project's own and agrees with it.
- A blocked file held second place to **Track** when a command named it by its whole path, or carried another
  project's name when read alongside the computer's own tracked list. A project's rules now come first and stay its
  own; a file only the computer tracks still says **This computer**.
- In the Codex desktop app, a stopped turn's full answer is no longer folded away behind the one-sentence Stop
  message when everything in it came from files you track, or nothing did. The VS Code panel and the terminal keep
  the one sentence.

## [0.3.4] - 2026-10-11

### Added

- **Step by step** in a report shows each stretch of what your AI did as a card, headed by what it wrote, with every
  step a row of its own. Helpers open on the same cards.
- A path is easy to read at a glance. The file's name sits whole in its chip and is never broken inside a word. Its
  folder is written under it. In the Files tab and the Conversations window every file stands under its folder's row,
  and that row stays in sight while its files scroll.
- A file you block on the whole computer is private in every report. Its row says **This computer**, and its window
  says the rule is changed on the computer's page, not in this project.
- When Claude Code is stopped by your rule, the chat now says so. agentwhy says it kept your AI from reading the file
  and that there is nothing to do, and your AI says agentwhy blocked it - as Codex already did.
- When only a helper your AI started read a file you track, the end of the turn says so. Your AI is asked to say it as
  a helper's read, not its own.
- A private file is now also recognised by its own text. If what a command showed holds lines of a file you block or
  track, the report says your AI read it, whatever the command looked like. The text is compared by hashes salted for
  each run and never stored.
- A week in Conversations opens on today when today holds a conversation.

### Changed

- **Block** writes one file at your project's main folder as that file alone, and a deeper file as its path. Claude
  Code applies a rule of a bare name to every file of that name. A rule like that now says so on its Settings row and
  offers **Only the one in the main folder**.
- **Track** reads a path the way a block does. A file tracked as `./lessons/a/exercise.py` used to match nothing, so
  the report and the end of the turn missed its read.
- The add window in Settings and the onboarding no longer takes a typed name: you pick a file or drop one. A file
  picked in your system's window is written as that file. A name found in several places asks **Which one do you
  mean?**, with nothing ticked.
- A conversation's row is placed by when it was last active. The Claude desktop app writes to old conversations, and
  they used to jump to the top.
- Where a command printed files without naming them, the row says **Couldn't check fully** instead of guessing
  **Nothing private**.
- The pill under *What happened* says **See every file**, because the Files view lists every file of the
  conversation.

### Fixed

- `refuse` now stops more ways of reading a blocked file:
  - a listing handed to a program - `find -exec cat`, `find | xargs cat`, `cat $(find …)`, `| while read f`, or a loop
    over `$(find …)` or `$(ls …)`;
  - a folder a line finds while it runs (`d=$(find …); cat "$d"/*`);
  - a glob into a blocked folder, a brace list, or a glob after a `cd`;
  - a search inside `if`, `then`, `{ … }`, `do` or `!`.
- `refuse` no longer stops a line that only lists names: `rg --files -g note.md`, `find . -name note.md`,
  `rg --files | rg note.md`, or a `find` that leaves the file out with `! -name`. A refusal names the file a rule was
  written for (`note.md`, not `**/note.md`).
- A file your AI printed in a loop, however the loop was written, is now **read** on the report and in the chat.
  Names an `ls -R` or an `ls` of a folder printed are placed in the folder they were listed in, so they are no longer
  taken for files of your project's main folder.
- A blocked folder is called **A private folder** on the report, in To fix and in the onboarding, not *A private
  file*.
- Codex: a conversation that reached nothing private says **Nothing private**, even where Codex's own records leave
  gaps. An output that a cell returned whole counts as what your AI saw. A listing whose end is not recorded no
  longer makes a row say *Couldn't check fully*. A conversation whose only private reads were files you track says
  **All good**, as its row does. A cell that never compiled ran nothing. Two conversations Codex gave the same title
  are kept apart.
- A name that is no file on disk - such as Codex asking after `AGENTS.md` in every folder above the project - is no
  longer a row of the report.

## [0.3.3] - 2026-10-08

### Added

- A conversation's row in Conversations and in This month, and its report, now say where it was held - **terminal**,
  **code editor**, **desktop app** or **script** - beside the name of the AI, in the same grey badge. Where the record
  does not say, the badge names the AI alone. No page says *VS Code*: which editor it was is not something agentwhy has
  measured yet.

### Fixed

- A file your AI read is now **read** on every part of the report, not on its row alone. Its row said *Read - tracked*
  while the window its **See 1 file** opens said your AI had not opened any file, and the Files tab, Helpers and
  Advanced said *Name only*. A command that listed a folder and printed one file beside it was taken as a read of the
  folder too; now only the printed file is.
- In VS Code's Codex panel, a `cat`, `head`, `tail`, `nl` or `sed` of one file is now a read when the file's text was
  printed. The panel records no exit code for most commands, so such a row said **Couldn't check fully** even after the
  AI quoted the file back to you. An error message alone is still not a read, and an exit code that is recorded always
  decides.

## [0.3.2] - 2026-10-08

### Added

- A file your report says is **Blocked** or **Track** can be changed from the report itself. The badge on its row is now
  a button with a pencil: it opens a window that names the rule holding the file, says how many other files of the
  conversation that rule covers, and offers the other mode - or, under the two, stops protecting it altogether. Before
  this, a file you had already set up was a dead end on the page, and the only way to change your mind was to find it
  again in Settings.

### Changed

- The **Protect this file?** window says less. Its sentence repeated, almost word for word, what the **Block it** card
  under it already said; now it names the file once and says the choice can be undone in Settings, and each card says
  what that answer does.
- **Yes, just track it** is mint, like every other confirm in that window. It was coral, which read as a warning
  against an answer the window is there to offer.
- The report no longer says *Claude Code* where it means the AI of that conversation. Reading a report of a Codex
  session, a dozen sentences - the Fix it step, the Files tab's windows, the questions at the end - named the wrong
  app. They say **your AI**, in all three languages.

## [0.3.1] - 2026-10-05

### Added

- The **Files** tab of a report lists every file of the conversation, private or not. Before it listed the private ones
  only, so a conversation that listed a folder showed two of its eleven files: you could not see what else your AI had
  been among, nor make one of those files private from there. Each row says what your AI did with the file, and a file
  no rule marks private carries **Make it private**. Names your AI only saw, past the first 200, are counted under the
  table rather than dropped in silence.
- **In what order?**, beside the filters, puts those rows in the order your AI went. Each moment gets a heading in
  words - *First*, *Then*, *Helper 1, first* - over the files that came up then, and the choice is offered only where
  the files came up at more than one moment. The first version of this numbered the rows instead; a column of 1s said
  nothing a person could read.

### Changed

- An everyday file your AI **read** now opens the same window a private file opens: what happened to it in sentences,
  with the tool each call ran and when, the same facts as a diagram, and the full record. Before, it opened three
  answers that said neither when nor how. A file your AI only saw the name of keeps the short window, which now says at
  which moment that name came up. Where agentwhy never followed what became of a file's contents - it does that for
  private files only - the record says **not tracked** rather than *no*: never having looked is not the same as having
  found nothing.
- **Protect it** and **Make it private** now ask what should happen when your AI reaches the file: **Block it**, which
  is what they have always done, or **Track it**, which lets your AI read it and tells you every time it does. The
  sentence, the tick under it and the button follow your choice, with no script needed. Tracking a file your AI was
  being kept from is the coral button, because it takes that away; on a file nothing was keeping from it, both are
  mint. A file that is already blocked is still switched in Settings, where every rule is listed.
- Codex conversations now say what agentwhy did establish, instead of **Couldn't check fully** standing over
  everything. A conversation whose record names a private file it saw says *Only saw a name*; one that read a file you
  track says *Read - tracked*; one your block stopped says *Stopped*, which now outranks a name seen. A report whose
  only gaps are the ones Codex's own format leaves says **All good.**, as its row does. The badge still says the record
  has gaps, *Your setting* still says *Not known*, and no conversation moves out of the fold it is listed under.
- Codex conversations held in **VS Code's panel** are read as fully as the ones held in a terminal. The panel writes no
  command of its own into the record - measured over every conversation of 2026-10-02 to 10-05 - so agentwhy now reads
  the commands those cells wrote out, and what one cell returned whole is read as what the model was given. Before,
  every panel conversation said *Couldn't check fully* while the same question asked in a terminal was answered.
- Settings' second alert row is named **When my AI opens a private file, or is stopped**, and its example is the line
  agentwhy itself writes, under agentwhy's own mark. Before, the example showed your AI saying it - a speaker that
  never says this one: your AI speaks only when something was read out of a file.
- In the sidebar, **See what's missing** is white rather than coral - reading what a record misses fixes nothing - and
  two small, muted links, **Sponsor agentwhy** and **For companies**, sit over the language choice. Nothing on a page
  asks for money in coral, a card or a banner.

### Fixed

- A file your AI read through a command like `head | cut`, beside `ls` and `file` in one line, is credited as read.
  Before, the line was read as a listing, so a file you track could be read with nothing said about it.
- A record with gaps names a file you **track** that it reached, not only a blocked one. Before, a conversation that
  read a tracked file said nothing at all on its row, while the same read of a blocked file was named.
- A number given to an option, the code an interpreter is handed, the header of a cell's output, and a folder in a long
  listing are no longer taken for files of your project.

## [0.3.0] - 2026-10-05

### Changed

- The conversations agentwhy could not check fully now wait behind one line you open when you want them, instead of
  filling your week. The line still says how many there are and, in a few words, why - and the card above your calendar
  still counts them; the rows, the full reason and the command that includes them are one click away. Every Codex
  conversation lands on that list, so on a project you work on with Codex it was the longest thing on the page.
- Switch project is wider, and you can sort your other projects by name: the **Project** heading steps through newest
  first, A-Z and Z-A, and the line above the table says which order you are looking at. The line that heads the table
  also stands further from the card of the project you are in.

## [0.2.1] - 2026-10-04

### Fixed

- When you ask your AI to run agentwhy in the background and send you the link, the link now opens the welcome page in
  a project you have not set up yet - the page that blocks your private files and turns alerts on. Before, it always
  opened your conversations, so the setup was never offered to anyone who arrived this way: in the Codex app, in the
  Claude desktop app and in Claude Code at a terminal alike, because all three reach for the same background command.
  A conversation you asked for by name still opens instead, and a project you have already set up still opens your
  conversations.
- Asked to run agentwhy where there is no terminal - a background command from ChatGPT, Claude or Codex - agentwhy now
  says which command gives a page you can open, instead of only that a command is missing. Before, your AI had to guess
  it from the full list of commands, and not every one of them did: some reported that agentwhy would not run at all.
  A script still reads what it always did; nothing starts by itself.
- Where agentwhy could not serve the page and saved it as a file instead, it now says what would serve one - run it
  again outside the sandbox, or type `npx @agentwhy/cli` in a terminal. Before, only the background form said that, and
  a run started by your AI left you on a saved page where nothing can be set up and no mark is kept, with no way back.

## [0.2.0] - 2026-10-04

### Changed

- Codex now blocks your private files from the first message, in the terminal and in VS Code, with nothing to approve
  in Codex. agentwhy writes its check into your own `~/.codex/hooks.json` and approves those two entries - its own and
  nothing else, never a folder's trust - in `~/.codex/config.toml`, after trying the check once the way Codex runs it.
  Before, the check sat in the project's `.codex/hooks.json` and waited for an approval the first VS Code conversation
  never sees, so a new project's first conversation could read the blocked files. The old project copy is taken out on
  the next setup write. The check finds its project by the Claude Code settings that run `refuse` and does nothing
  where no files are blocked; `init --remove` keeps it for your other projects and says how to take it out everywhere
  (`init --remove --codex`). Where your Codex file already runs agentwhy, the way it names agentwhy is kept and reused
  - but only when that is agentwhy and nothing else. A file naming it some other way (`bunx`, `pnpm dlx`, a path
  relative to a folder) has its entry re-pinned once to the way this agentwhy runs, shown in the plan before anything
  is written; `--command` still names any way you like.
- Settings' Codex line now says only what is verified: that Codex blocks from the first message, that it may still ask
  (with one click to make it automatic), or that it is not blocked yet. Uninstall says the check stays for your other
  projects, and offers taking it out of Codex too, unticked.

### Fixed

- In Codex, agentwhy now reads the same list of private files its blocking hook reads, including a list kept in the
  shared `.claude/settings.json`. Before, a chat could be called clean over a file that list blocks.
- A command agentwhy stopped in Codex is said again where Codex's hook input names no session.
- After your AI read a file you let it read, a later reply no longer says "earlier your AI read a key"; it says it read a
  private file you let it read.
- "Something looks like a key" on the report is no longer hidden when the key came from somewhere other than a private
  file - the environment, or another file read on the same line.
- A Codex conversation outside your projects - the desktop app keeps its quick chats in a folder of its own - no
  longer hears from agentwhy at all. Your home folder's own `.codex` configuration is never taken for a project,
  so those quick chats stay out even though they live under your home folder. Its Stop hook speaks only where a project you set up holds its hook file; a
  command agentwhy stopped is still explained wherever the hook ran.
- In the ChatGPT/Codex desktop app, the messages after a tracked read and after the first quiet reply now ask the AI
  to repeat its full answer - that app folds everything before agentwhy's bubble into "Worked for ...", so the answer you
  asked for was hidden behind a one-line confirmation. In VS Code, where nothing is folded, the short sentence stays
  and nothing is said twice. What must not be repeated - a key, private data, a stopped file - is still never asked
  back.
- A file on Track is now said as "read, as you allowed" every time your AI reads it - before, the message came only
  when agentwhy also recognised a key in what was read, and otherwise you heard "no value found" in English, or in
  the ChatGPT/Codex app nothing at all.
- A command that prints a file next to a `find` in one line - `cat x || find . -name x` - now counts what it printed,
  like `ls` beside `cat` does. Before, a key read this way was missed.
- The Settings row of a file on Track now says when Claude Code still blocks it anyway - a wider Block rule, like the
  one for all `.env` files, also covers it, and Claude Code's own rules allow no exceptions. The row names the rule
  and the two ways out: switch that rule to Track, or rename the file. In Codex, Track works as is.
- In the Codex apps, what agentwhy says once per conversation is now really once per conversation: "agentwhy is
  keeping watch" came again after later replies, and could miss the desktop app when the same conversation was open
  in VS Code too - Codex gives one conversation several session ids, and agentwhy now groups them by Codex's own
  thread index.
- After agentwhy stops a command, the sentence for the AI now says "don't try to read it another way **now**" - told
  "never", the AI refused to read the file even after you allowed it in Settings and asked again in the same chat.
- A private file read by its bare name - `cat demo.env`, with no `./` and no folder in front - is now treated like any
  other read of it: the blocking hook refuses it, and a key it printed is noticed. Before, the name slipped past both,
  and the line under the reply said nothing had been opened.
- A file you set to Track now stays allowed even when a wider Block pattern also matches it - whether it was read by
  its name or by its full path, and agentwhy's blocking hook lets it through. In Claude Code the app's own permission
  rules can still refuse such a file; that needs the wider Block row switched to Track, or the file renamed.
- A key your AI read with a command such as `cd apps && ls -la && cat .env`, and then wrote in the chat, is now noticed.
  Before, agentwhy said a private file was opened and no key was found.
- A shared report no longer folds several private files outside the project into one row.
- Opening the report from the chat waits for a project with many conversations to be ready, instead of falling back to
  files after 10 seconds, and no longer starts a second page server beside one that is busy.

### Changed

- The line under a reply when something private landed in the chat is now plain words in your language, saying what
  it was: "A key from one of them is now in this conversation — change it", "— check it" for a template's value, and
  "Private data from one of them is now in this conversation — see what to do" for a file with no key in it. What
  Claude or Codex is asked to say follows it: private data is never called a key to replace.
- Codex now hears from agentwhy as Claude Code does - in the ChatGPT/Codex app, VS Code and the terminal: at the end of
  a reply Codex says when a key from a private file is in the chat, when it read a file you let it read, and once per
  chat that nothing private was opened. What Codex is asked is short and in your language, and a command agentwhy
  stopped is said in one sentence. The Codex hook agentwhy already set up does it, so nothing needs approving again.
- Settings → General has a switch for system notifications: the notification agentwhy shows in the corner of your
  screen, on a Mac. Before, only `agentwhy notify` turned them on or off.
- When you say yes to Claude's offer to open agentwhy's report, it now opens as the live page `npx @agentwhy/cli` gives
  - at a local address, among all your conversations of this project, with "← All conversations" leading back to them,
  marks and Settings working - and the chat goes on at once. A page already open is reused, so its address stays the
  same. `agentwhy start` gains `--session <id>`, `--quiet`, and `--detach`, which serves from the background. Where
  agentwhy cannot keep running in the background, as in Codex's sandbox, the pages open as files and it says so.
- In the Claude desktop app, when a key from a private file lands in the chat, Claude now says so in its own reply, as
  it already did in the terminal and in VS Code.
- In the Claude desktop app and in VS Code, after the first reply of a chat in which your AI opened no private file,
  Claude now adds one sentence from agentwhy saying it is keeping watch and nothing has been opened so far. Once per
  chat, never after every reply, and not in the terminal, where the line under the reply already says it.
- A key from a private file you let your AI read (set to Track, not Block) is now said as a read you allowed - "Your AI
  read one you let it read. Nothing to do." - and Claude's message says the same, instead of asking you to make a new
  key. The report, To fix and `agentwhy check` agree: such a file is never on the list of keys to change.
- When a key from a private file lands in the chat, Claude's message about it is now at most three short sentences in
  plain words: that agentwhy noticed it, to make a new key where it was issued, and whether to open the report. Before,
  it was three paragraphs about session records and rotating credentials.
- With system notifications turned on (`agentwhy notify --notify chat,os`), what agentwhy says at the end of a reply -
  that your AI has not opened a private file so far, or that it read a key from one - now comes as a notification too,
  not only as the line under the reply. The Claude desktop app folds that line away under "Claude Code notice", so
  until now the only notifications there were about helpers.

- Settings, the welcome page's last step and `agentwhy init` now say where to approve agentwhy in Codex: open Codex in
  a terminal in your project, and when it asks whether you trust the folder and then about agentwhy, say yes both
  times. Codex in VS Code asks neither, and skips agentwhy's block without a word until then, so a project could look
  blocked in Codex while VS Code's Codex still opened `.env`.

- On a computer where you use Codex, setting up a project blocks your private files in Codex too, from the start.
  Before, Codex was blocked only in a project that already had a Codex conversation or a `.codex` folder, so a new
  project set up on the welcome page was blocked in Claude Code alone, and the first Codex conversation in it could
  open `.env`. Codex still runs agentwhy only once you approve it in Codex, and the welcome page's last step says so.

- Where agentwhy finds no Claude Code or Codex conversations saved at all, `start`, `sessions` and `check` no longer say
  only that this folder has not been used yet. They say it may also be running where conversations are not saved - an
  AI app's sandbox or virtual machine, as the Claude desktop app's chat and the Codex app's sandbox are - and to run it
  in a terminal on your own computer in that case.

- A call Claude Code's auto mode refused is read as a call that did not run. Auto mode is Claude Code's starting
  permission mode since 2.1.283, and until now such a conversation was listed as one agentwhy could not check fully.
- `check` and the notice in the chat say who stopped an attempt. "Your rules held" counts only what a rule refused;
  what auto mode refused is said as "Auto mode stopped …", and a notice about it says the attempt "was stopped" rather
  than that a rule refused it.
- A call you turn down at Claude Code's prompt is still read as not established: that it does not run has not been
  measured yet.

### Fixed

- A private file listed by one command and read by another no longer appears twice on a report's to-do list.
- A report of a conversation that read a file you set to Track no longer shows "Something looks like a key" over a key
  that was in that file, and no longer says the file held no key when it did.
- After Claude says that a key from a private file is in the chat, agentwhy no longer adds "Nothing new now. Earlier in
  this chat your AI read a key…" right under it, in the chat and as a notification.
- "So far your AI hasn't opened any private files" is no longer said in a chat where your AI opened one. With the
  default alerts, opening a private file without reading a key from it is not announced, and the line that says
  nothing was opened was said instead.
- In the Claude desktop app, alerts no longer say "Finished agent not checked: it is not in the session's records yet"
  after many replies. There, a helper nobody asked for finishes after a reply and leaves no record at all, so there was
  never anything to check, and the "yet" was not true. agentwhy now says so once per chat, in your language, and not
  again.
- Asked by an AI app to start agentwhy, the address it sends you now opens the welcome page in a project you have
  not set up, as typing `npx @agentwhy/cli` in a terminal does. Before, it always opened your conversations, so the
  setup was never offered there.
- In a project with no AI chats yet, the pages now show what you just set up. After the welcome page's last step,
  Settings still said your private files were not blocked and alerts were off, though both had been written, and a
  change made in Settings on that page did not show either. The welcome page's last button now goes on to
  Conversations, as it does in a project with chats, instead of Settings.
- On macOS, opening agentwhy no longer makes the system ask whether the app it runs in may read your Documents folder.
  The list of your projects looked into every project's folder to say whether it is still there and set up; a project
  in Documents, Desktop, Downloads, iCloud Drive or on another disk is now left alone until you pick it, and listed
  without a status. Folders the ChatGPT app makes for a chat with no project are no longer listed as projects.

## [0.1.0] - 2026-09-30

### Added

- A value from a protected file in the conversation is now said by your own agent, not only as a grey line. The turn
  is kept open and the agent tells you what agentwhy found, what it means and that rotating the key undoes it, in
  its own words and your language, then offers to open the report — running it only if you say yes. The line stays
  beside it, as agentwhy's own record.
  - Measured before it shipped: in eleven sessions of eleven the agent relayed it, never went back to the file,
    never repeated the value, and never ran the offered command before an answer.
  - Only where a person is reading: the terminal and the editor extension, not `claude -p`. Never inside a
    continuation it caused, and once per finding.
  - `--say line` (or the Settings view, or `agentwhy notify --say line`) keeps the grey line alone.

- `agentwhy report --quiet` says where the report is and nothing about what is in it. The summary names protected
  paths and what became of each, which is not what should land in a model's context when an agent opens the report
  because you said yes.

- Settings on the page has a third panel, "What you are told, and when": which findings are said, when a quiet turn
  says so, and where a notice is shown. A click writes it — unlike a hook, this changes what you hear and never what
  your agents may do, so there is nothing to confirm first, and choosing the other answer undoes it.
  - Each row says whose answer is deciding: this project's, yours everywhere, or agentwhy's own.
  - Opened as a file, where the page writes nothing, each row carries the `agentwhy notify` command instead.

- `agentwhy notify` says what you are told when a turn ends, and changes it: `--on` which findings, `--clean` when
  a quiet turn says so, `--notify` where it is shown, `--everywhere` for every project, `--reset` to take answers
  out. Run with nothing, it says what is set and which answer — this project's, yours, or agentwhy's own — is doing
  the deciding.
- What you want to be told is a choice you make once, not a flag in a hook's command line: `watch` reads
  `~/.agentwhy/notices.json` on every run, so a change reaches the next turn without editing a settings file or
  restarting a session. One set of answers for you, and one per project that wants its own.
  - The order is: a flag written in the hook command, then this project's answer, then yours, then the built-in one.
  - A file that cannot be read leaves the built-in answers standing. A hook that stopped watching over a settings
    file would be the worst of both.

- A quiet turn can say so. Silence could mean "nothing happened", but equally "the hook is not installed" or "it
  could not read the session", and a monitor that cannot tell those apart is not one. `watch` now says, on the first
  quiet turn of a session, that the session is being watched — once, by default. `--clean every-turn` says it after
  every reply, and `--clean off` keeps the silence there was before.
  - A quiet turn is never reported as a quiet session: where an earlier turn found something, the line says both,
    and says the earlier finding in the past tense, since a hook cannot know whether the key has been rotated since.
  - A turn that could not be read is never called quiet.

- The page says when a project has no `watch` hook, above what the run found, with a way straight to the switch
  that installs it. A monitor nobody turned on is worth nothing, and the page is where a person already is.
- `agentwhy watch --on refused` asks for one more kind of notice: an attempt a rule refused, where nothing was
  reached. It is the only notice that asks for nothing back — it says a rule held — and it is off unless asked for.

### Changed

- agentwhy is open source, under the Apache License 2.0. No version was published under the license it replaces.

### Fixed

- `init`, and the switch on the page, install `watch` on both of the events it needs. Until now only `SubagentStop`
  was written, so the hook found what a delegated agent did and had no way to say it: nothing appeared in the
  conversation, and the session's own agent — the one with no `SubagentStop` of its own — was never checked at all.
  Running `init` again adds the missing half to a project that has one.

- Reading a session is five to twenty times faster, and the gain is largest on the longest sessions: a real 65 MB
  transcript went from 4.2 s to 0.8 s, and a record-heavy 20 MB one from 15.5 s to 0.8 s. Three pieces of work inside
  the report build were the cost, and every command paid it — `report`, `check`, `start` and the `watch` hook that
  runs when a turn ends.
  - The URL-password pattern was retried from every position of a transcript line, and those lines are long: a CPU
    profile put 3.7 of one run's 4.4 seconds inside that one expression.
  - Values read from protected files were looked for by taking a cryptographic hash of every window of every text.
    Each window is now fingerprinted first, and only a window that could match is hashed.
  - Path patterns were recompiled on every comparison instead of once.

