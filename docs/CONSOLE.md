# The console

The console is a web page for AI chat and a terminal on your own computer: chat with Claude (and Codex or a
local Ollama model) per project, see and resume your sessions, and a terminal. It is one file, `console`, with
nothing to install beside it. Rules: `openspec/specs/console/spec.md`; planned work: `openspec/changes/`.
Code: `src/Console/` (its `README.md` has the file and data details). Tests: `tests/console/run`. Rule IDs with
AGT, SITE, CLI or DEL are Dalan's own, in its repository.

## 1. Quick start (Linux, macOS, Windows)

On this computer only, as your own user (never root or Administrator):

```sh
console projects add work ~/src/app    # a project and its folder
console start                          # runs the console, and starts it again after a crash
console open                           # in a second terminal: a link that logs in this computer's browser, once
```

The console listens on this computer only. Claude Code and Codex may come later: the console offers to install them in
Settings > AI accounts (CON-281 to CON-283).

### From your phone, through Dalan

Dalan (`https://dalanet.ir`) carries the page to your phone over an outbound tunnel; the computer needs no public IP. Its
program is `dalan`, and its guide leads through every step (`https://dalanet.ir/guide/console`):

```sh
dalan login <key>                      # once
dalan console setup --name mypc        # once
```

Today `dalan` brings its own copy of the console, on the same data; run one of the two at a time.

The service is systemd on Linux, launchd on macOS and the user's "Run" key on Windows (AGT-14), so the console starts
again after a restart or a new login.

`setup` keeps the site `mypc`, sets it to "only me, with my passkey", turns the console on with `auth dalan` and the
site's address, adds the current folder as a project when there is none, saves `mypc` as the console site and
installs the Dalan service. `dalan` runs the console as a child process ([CONSOLE-CONTRACT.md](CONSOLE-CONTRACT.md)): no
second terminal, and it starts again after a restart. With no passkey yet, it prints a one-time link with steps and opens it in the browser on a desktop
(AGT-34; `--no-open` skips that). Make the passkey there, or open the link on your phone. On Windows pick "Windows
Hello"; with no Windows PIN that choice is missing (Settings > Accounts > Sign-in options > PIN). Then open `https://mypc.dalans.ir`, and install it as an app from the browser menu. Run `setup` again
any time (the site stays); `--no-service` skips the service (then `dalan start`).

`setup` also locks the console to this computer (AGT-35, SITE-62): it asks for your sudo password once (Windows: the
Administrator prompt) and keeps a secret, the proof, in a file only root can read (`/etc/dalan/console/<site>.key`;
Windows `%ProgramData%\Dalan\console\<site>.key`). After that no other computer can take the console's name, and
nobody with only your Dalan login can add a passkey. When you already have a passkey (or the console was locked to
another computer), setup prints a six-digit code: open the console on a device with your passkey, Settings > "Add a
device", and type the code there. With no sudo, setup says the console is not locked and goes on.

### A new phone or computer

A passkey stays on the device that made it (unless your password manager syncs it). To add another device:

- On a device that has the passkey: console > Settings > Devices > **Add a device** (CON-96, CON-167). Pick Phone or
  tablet: the console shows a QR that works once, for 5 minutes, with Copy link and New code. Scan it with the new
  device's camera (or open its link there) and make the passkey. Pick Computer: the console shows
  `dalan console setup --name <console>` and a field for the six-digit code that setup prints there.
- Or on the console's computer (also in the console's own terminal): `dalan passkey link`. Once you have a passkey it
  asks for the sudo password (AGT-36), then prints the link and its QR.

Logging in to Dalan alone never adds a passkey to a console that has one (SITE-60).

`setup` is the only way to run the console behind Dalan: `console serve` in one terminal and `dalan http 8792` in
another no longer work together (CON-85). `console health --live` checks that your
the AI works with the console.

The navigation has five tabs (CON-154): **Projects** (each project with its active threads; a tap opens its main
session, New project opens Settings › Projects), **Chat** (the chat list, or the open chat),
**Tasks** (below), **Terminal** and **Settings**. On a phone they are the bottom bar, on a computer a dock at the side. Back in a chat, or a swipe from the
screen's back edge, goes thread → main session → the list; it never opens the Terminal. On a phone a swipe to the
right on an empty place of the chat (not on a message or the message box) does the same (CON-206).

**A project's folder** (CON-489 to CON-491): in New project, **Add local folder** browses the computer's folders: tap
into a folder, then **Choose this folder**. Hidden folders, the console's own folder and folders of a deny rule are not
shown, and only folder names are read. A path can still be typed by hand (**Type the path**). One level shows at most
`folder_list_max` folders.

In the chat list, **Pin** on a card keeps that chat first on every device, and the app filter beside Search shows only
the chats one app made (CON-156).

To reply to a message, pull it sideways with a finger (or double click it with a mouse): its quote waits above the
box with ✕, and the message you send starts with it, so Claude knows what you answer (CON-155).

On a computer, hold the mouse over a message for its small toolbar (Reply, Copy, More), or right-click it for the menu:
Reply, Copy message, Copy as Markdown, Delete message (CON-276). A message you send while the account is at its usage
limit waits in the console's queue ("Queued") and goes by itself when the limit resets; Delete takes it out first, so
it is never sent. Delete on a message that already ran only hides it in this browser; the session keeps it (CON-277). A limit holds only the model (and engine) that hit it: on another model the chat sends at once, and a pick of another model sends the held messages now; back on the limited model they wait again until the reset (CON-348, CON-349). A model in `free_models` never waits for a limit (CON-351).

Send works while an answer runs, also in a main chat on Codex, which takes one message per answer (CON-615 to CON-617). What you
send then waits at the end of the chat ("Queued · sends after this answer") and goes after it, one at a time and in order. A new
message never cuts the answer. Stop ends only the answer that runs; then the next waiting message goes. At a usage limit the
label says that it waits for room on the account. On Codex the waiting messages, with their photos and files, are kept over a restart.

On an answer the toolbar starts with a smiley: pick 👍 ❤️ 🎉 👀 🚀 🙏 and a small chip shows under the answer; click the
chip to take it back. Your reactions are kept with the session on the PC (CON-285). Claude may react to your message the
same way: it adds `[[console:react 👍]]` to its answer, which the console hides and shows as a chip under your message; it
costs no extra turn (CON-286).

The Terminal tab works like a Linux terminal (CON-71): tabs on top, one per shell open on the PC; **+** at the end opens a new shell in a new tab, **×** on a tab closes its shell, and `exit` closes its tab too. A reload or another device shows the same tabs. Under the terminal, on a phone only, is a key bar (Esc, Tab, Shift, Ctrl, Enter, ^C, paste, photo, arrows); a dropped shell connects again by itself. When the phone keyboard opens, the page fits the space above it, so the key bar and the message box sit right on the keyboard, and the bottom tabs step aside until it closes; the browser's own bars never hide them (CON-49).

Beside the message box is a microphone (CON-42 to CON-44, CON-46, CON-51, CON-52): press it and speak, the words appear live after the text already there; press it again to stop. It uses the browser's own speech recognition (Chrome on phone and PC, Safari), so the voice goes to the browser's speech service and not to the console; where the browser has none, there is no microphone. It listens in the page language (Persian or English), or in the recognition language picked in ⚙︎ Settings › Language (CON-166: English US or UK, Persian, Arabic, German, French, Spanish); a long press on the microphone opens a small menu to pick Persian or English alone (a tiny badge such as FA or EN shows it). A picked language stays when the page language changes. If the browser refuses the microphone (`not-allowed`), a box gives the steps for your device (CON-46). If the device's speech recognition has no such language (`service-not-allowed` or `language-not-supported`; an iPhone has no Persian dictation, even in a Home Screen app where English works), the box says so, shows the code and language, and has a button to speak the other language (CON-51). A recognition that hears nothing says so (CON-52). Stopping and starting again is safe: a new dictation waits for the old one to end, and its late words are ignored (CON-60). A test for Persian hears the voice on the device itself: see [Speech to text on this device](#speech-to-text-on-this-device-a-test). If the session's stream drops, a sent message waits, the page reconnects at once and sends it (CON-61). A sent message stays in the box, and the send button waits, until the console says it has it; only then the box is cleared (CON-113). With no answer in `send_wait` seconds the page reconnects and sends it once more (the console takes it only once, also after a restart); if it still does not arrive, or the console refuses it, the text stays and a toast says so, never a line in the chat. Press send again: it is the same message, so it is in the chat once even when the first one had arrived; when its answer comes late, the box empties by itself. If you change the text first, it goes as a new message and the earlier one is withdrawn, unless it had already arrived: then both are in the chat (CON-492). A new chat whose line drops goes on as the same chat (CON-493). Text that never arrived comes back to the box when you open that session again. If you open a thread before the console says it has the message, it waits and goes again (taken once) when you come back, unless the console already took it; a message sent while Claude works or compacts stays in the chat when you open it again (CON-317). Each turn has a heading: a mark, "You" or "Dalan" and the hour; your words sit in a framed box and each answer has Copy under it (CON-186). Where a day starts, a small line says the day ("Today", "Thursday"); a message's full time is in its tooltip, and the ✓ line of an answer ends with its hour (CON-114). Every text Claude writes in a turn shows, also between tool calls, after a reconnect and when you open a running session (CON-77): the console keeps the turn's texts and tools and drops streaming pieces first, and a page that missed something reloads the transcript. A Persian answer with English words, `code` or a numbered list reads right to left: each paragraph, list, heading and table cell takes its own direction, and English runs and code are isolated (CON-76).

**Speech to text on this device (a test)**

⚙︎ Settings › Language has the switch "Speech to text on this device (test)", on by default for Persian dictation in supported browsers (CON-545). This browser remembers your choice. Audio stays on the device in this mode. If you explicitly turn it on and select another language, the microphone asks you to pick Persian. Turn the switch off to use the browser’s speech service again.

- **The first time**: the console downloads the files once (about 40 MB) and the browser takes them from the console (about 39 MB) and keeps them. Preparation starts by itself after the page or installed app opens, in the background (the service worker brings the files, also while you are away). You can type meanwhile; the ring on the microphone shows each transfer, and Settings says nothing about it. Once the ring clears, press the microphone to speak. A failed download shows a note at the microphone and tries again on reconnect or when you press. When the browser deleted them, they come again by themselves. Sign out and Hard refresh delete them too.
- **Speaking**: the words appear live, and a corrected version takes their place. What you type meanwhile stays. Press again to stop: the last words come a moment later. Sending, leaving the chat or hiding the page frees the microphone (CON-547).
- **When it does not work**: one message says why (the browser, the memory, the microphone or the download), at the microphone when it could not get ready. Turn the switch off to have the browser's dictation back (CON-548). Allow roughly 100–150 MB of extra RAM during loading. This estimate includes 42 MB of unpacked files, the model in memory and download buffers. Peak use on phones is unmeasured.
- **Source and license**: [TinyASR](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b), GPL-3.0-or-later, with Silero VAD, MIT. The console downloads these files separately from a fixed commit. It verifies their SHA-256 against `src/Console/Speech.cs` before storing or serving them (CON-546). The files stay in the `speech` folder under the console data folder until `console uninstall` removes them.

On the Sessions page press **Select** (or long-press a card): every card gets a big checkbox and a tap ticks it instead of opening it. "Select all", then Archive or Delete for all of them; Delete asks once (CON-36, CON-37, CON-39). Archive is the console's own list: sessions you archived in an older console are not in it, so archive them again here, all at once.

Under Search, the chat list has the filters **All** (every chat not archived), **Active** (working, waiting or with an open PR), **Pinned** and **Archived**; the Projects list has **All**, **Pinned** and **Archived**, and the threads column **All**, **Active** (with its count) and **Waiting** (CON-165). A chat or project list keeps its pick in this browser. A project's Pin is in its row; Archive is in its settings and only hides it from the list (folders, chats and memory stay); an archived project has Restore in its row.

A project's gear (its row and the chat header) opens **Project settings** (CON-168): General (name, icon and colour, instructions, "Automatically resume work after usage limits reset" (CON-225), Archive, Delete), Memory (the initial goal, the rules, add a rule), Folders and Usage (its tokens of the last 90 days). The goal and instructions go to every session and thread of the project. The chat's own account is the chip on the grey line under the title (CON-119).

**Automatic resume after a usage limit (CON-225 to CON-228).** The setting is per project (Project settings, General; `auto_resume`, on by default, kept as saved). A background scheduler in the console process (never a browser tab or a model) looks once a minute at what a limit paused: a thread (state limited, its task kept) and the project's main session (a record in the store). When an item's time has come (its reset time plus `resume_delay`), the console reads the account's usage again and goes on only when every known window (5 hours, weekly) has room; a full window sets a new reset time to wait for, an unreadable usage is "unknown", not available: it is asked again after `resume_backoff` (doubled each time, at most 15 minutes) and after `resume_tries` tries the work waits for the owner (audit: `resume_gave_up`). The main session is told first to go on, with the queue; its threads return to the queue (priority, prerequisites and `thread_max` as always). Each resume sets the next earliest look, so a turn that hits the limit again waits longer. A task the owner or the main session stopped, cancelled or closed, a question, and a session the owner ended are never resumed; paused work survives a restart and is resumed once. Provider limits: a Claude account's usage windows (`five_hour`, `seven_day`) and a Codex account's quota windows (CON-350) drive the resume; local models have none, so their work is not resumed by usage. Work that a lost connection cut: see **Work the network cut** under Network.

The Chat tab holds general chats (CON-181, CON-191): one list under one label, the app filter beside Search; New chat at the bottom of the column starts a chat tied to no project, in the console's own folder `~/.local/share/dalan/console-chats` (`DALAN_CONSOLE_CHATS` moves it); a project's main session and its threads open only from the Projects tab, and only the main session hands tasks to threads.

In the chat, every code block has a copy button at its top right (CON-30), and the title of a session shows its project as a badge, so you see at once which project a new session starts in (CON-31).

Each project has a coloured icon, shown before its name everywhere: chips, session cards, the chat bar, ⚙︎ Settings
(CON-72). Press the icon in ⚙︎ Settings → Projects to pick one of 20 icons and 8 colours. A project with no pick shows a
folder in a colour taken from its name.

**The first account (CON-452 to CON-459).** While this computer is signed in to neither Claude nor Codex and no account was
added, the home page asks for one, the header says **Add account** in place of the usage rings, and a message opens a
question instead of an error. All of them open ⚙︎ Settings → AI accounts → Add AI account, which is a guide of numbered steps:

- Claude: run `claude setup-token` in this computer's terminal (**Open the terminal** types it in a new tab, you press
  Enter), approve in the browser, paste the token. It needs a Pro, Max, Ultra, Team or Enterprise plan. The token lasts one
  year, is kept on this computer only, and is for nobody else.
- Codex: name the account, press **Sign in**, copy the one-time code, enter it on the ChatGPT page. The account is added by
  itself, also when the page was closed in the meantime.

**Not now** hides the welcome in that browser; Add AI account opens the same guide at any time. The first account becomes the
default when the default was this computer's own sign-in and nobody is signed in there; a later one never changes the default.
The console's terminal does not use Secure Connection: `claude setup-token` there needs the computer's own way to the internet.

Your normal Claude login on this computer is used ("PC" account). To use another subscription, add an account:
`claude setup-token | console accounts add work`. Each session runs on its own account (CON-32): inside a chat
the account button in the app header is that chat's own (CON-119; it shows the account's usage ring); the small list marks the active account with a filled circle and **Active**, and a tap on any row moves only that session to it; it stops and goes on with the
same conversation. The app's default account does not change. In ⚙︎ Settings → AI accounts, ✎ edits an account's display name and note (CON-46), and when its plan ends (CON-447, below). The same menu also lists the local Ollama models that are on (CON-75), always last, after every online account, in a Codex chat too (CON-310): tap one and the chat goes on with it (on Claude); tap an account to come back to Claude. Their grip orders them among themselves (`account_order.local`), and the model menu and ⚙︎ Models use the same order. A local model gets a small prompt (`claude --bare`: no plugins, MCP servers, skills or CLAUDE.md), so a CPU can answer it (CON-90). The machine's own sign-in (`pc`) is never listed as an account (CON-302); a chat still on it is named by its engine. The six-dot grip at a row's start orders the accounts (drag, or ↑ ↓ on the grip); the order is one setting per engine, `account_order`, shared with ⚙︎ Settings → AI accounts (CON-303). On the sessions list, ⚙︎ Settings and the new-session home the header rings show the app's default; their panel shows only that account's 5-hour and 7-day windows, with Token history and AI accounts (CON-182). The default is picked in ⚙︎ Settings → AI accounts (a local model in ⚙︎ Settings → Models); open sessions keep their own (CON-32). There is one default account for both engines (CON-321): picking a Codex card makes Codex the default engine, so a new chat with no project starts on Codex with that account; picking a Claude card brings it back to Claude. A pick inside a chat never changes the app's default. A session keeps its own engine (CON-97): it reopens on Claude or Codex as it last ran, and a Codex chat's menu lists the Claude accounts under "Back to Claude" to bring it back. A Claude chat's menu lists the Codex accounts under "Codex (GPT)" (CON-271): tap one (while Claude is not answering) and the chat goes on with Codex on that account; the console gives Codex the chat so far. Every Codex row, in a Claude or a Codex chat, and every Codex card in AI accounts shows that account's 5-hour and weekly quota **used**, like Claude (CON-332): the console asks `codex app-server` on the account's own sign-in (`account/rateLimits/read`, never a model call), keeps it a minute, and when a read fails shows the last numbers with their time (CON-299 to CON-301). The model menu beside the message box lists the GPT models of every signed-in Codex account (CON-290), and the model decides the engine (CON-291): a GPT model moves the chat to Codex, a Claude model back to Claude. The menu lists only the models that are on in ⚙︎ Settings → Models (CON-294); the console refuses a model that is off, and a new chat or thread starts on Default instead (CON-297). A model an engine starts to offer comes on by itself; one the owner turned off or removed stays off (CON-295). A Codex error with no address means this PC cannot reach OpenAI: check the network, DNS, proxy or VPN (CON-292). A chat begun on Codex is a session of its own (CON-296): it is listed with the others (Codex's model and badge), read back from Codex's own files (`~/.codex/sessions`), so it stays after a restart, and it opens and goes on in the same Codex thread. Codex sessions made in the terminal are listed too; a move of such a chat to Claude goes on in a new Claude session that carries the Codex one.

**When a plan ends (CON-447 to CON-449).** In ⚙︎ Settings → AI accounts, Edit on a Claude or Codex account keeps its plan
end date and a repeat: none (you renew by hand), monthly or yearly. The console reads no date from a provider; it knows
only what you type. The card shows the date and the days left on the device you look at, and warns from `plan_warn_days`
before the end (the field under the accounts; 0 turns it off). With a repeat the card goes on to the next date, counted from the date you typed
(31 January, 28 February, 31 March); that does not say the plan was renewed. A new token for the same name keeps the
date; removing the account removes it. The PC's own sign-in has no card, so it has no date.

**Free resets of Codex (CON-460 to CON-463).** Sometimes Codex gives an account a free reset of its limits, with an expiry.
The account's card then shows one line, like "1 free reset · until 11:29" ("one until …" with several); with none, or when
Codex does not say, nothing shows. From `codex_reset_notice` hours before the expiry (a field under the accounts; 0 turns it
off) a notice shows on every page of the open console until you close it; closed once, it does not come back on any device.
**Use the free reset** asks first and cannot be undone. Only your press in the page does it: no timer, thread or main session.
When the result is not known (no answer in time), press again: the same request is repeated, so a second reset is not used.
A Codex without this function shows the count and no button. Behind Dalan's login the press works only through the agent's own site.
The console reads the count of an account signed in with ChatGPT from `codex app-server`; an API key has none.

**Claude's usage page (CON-464).** A Claude account's card has a button that opens Claude's own usage settings in a new tab. If
Claude offers you a reset, you see and use it there; the console reads and uses no offer of Claude.
In the console installed as an app (on a phone's home screen or a computer) the button is **Copy link** and never opens the page:
on an iPhone Claude refused the login in the app's own browser (CON-477). Paste the address in Safari or your browser. If
the copy is refused, the address shows in the card, selected.
`console usage-page claude URL` changes the address, `none` removes the button.

**See the plan on the site (CON-450, CON-451).** The button on an account's card, and in its edit form by the plan end date,
opens the provider's own plan page in a new tab: Claude's billing settings or ChatGPT's. Read the end date there and type it
here; the console reads nothing from the page. The site shows whoever is signed in there in your browser, so be signed in
with the same account; the address holds nothing of the account. An account added with an API key has no plan and no button.
`console plan-page codex https://chatgpt.com/admin/billing` changes an address (a ChatGPT Business owner's page);
`none` removes the button.

The second row of the session bar shows the chat's model, like `Opus 5.5` (CON-120): tap it to pick another model for
this chat only (or for the new one you are about to start). It applies from the next message; an answer that runs now
is not cut. There is no default model or effort (CON-121, CON-142, CON-419): a new session starts on its engine's strong model (`model_tiers`) with medium effort, you pick another in its chat, and the router selects a thread's setup (CON-401). The console never changes the main session's model by itself, not even for a simple message (CON-418); only a usage limit moves it, below. ⚙︎ Settings → Models has two parts (CON-183): **Parent defaults** (the permissions
of the sessions you start) and **Child threads** (the switch, the preferred engine,
its permissions and the near-limit report). Both are kept on the PC, so a reload, another device or a restart keeps them.
Old saved default models and efforts (and a project's models) are ignored and dropped. A session or thread keeps its own
model (CON-133): it reopens on the model it last ran on or was set to.
The model menu and the gauge list only real models and levels, never "Default". A main session kept on the old "Default"
goes to the strong model and medium effort when it opens; if no strong model is on, the CLI picks and the chip shows the
model it really runs.

**Near the usage limit (CON-420).** When the account of a project's main session has used `main_limit_switch` percent of a
window (95), or hits its limit, the session moves by itself, once, before the next message: first to another account of
the same engine with room, on the same model; else to the other engine on its strong model. It never goes to a weaker
model: with no such place your message waits for the reset, as before. One line in the chat says why it moved and to which
engine, model and account, and stays in the history. It does not move back by itself; your own pick always wins.

**Reasoning effort (CON-352 to CON-354).** Tap the gauge beside the model to drag the slider or pick a named level.
A model has the levels it lists itself (CON-555), up to Max. With no list, Claude goes to Max and Codex to Extra high. Instant and other fixed models have no slider. Codex's own `ultra` and `persistent` levels are not offered: they change how Codex works.
A new session starts on Medium (CON-419). The level goes to Claude as `--effort` or to Codex as
`model_reasoning_effort` on the next turn. It stays with this chat, even after a restart.

A new thread gets an effort for its task (CON-401). Change it inside the thread without changing the main chat.

### Tasks (CON-574 to CON-598)

Write a title in the box at the bottom of **Tasks** and press **+**. The box stays ready for the next task. You can dictate
the title or attach photos and files before you add it. If the connection drops, retry from the same box.

- Tap the circle to mark a task **Done** or return it to **To do**. Tap the title to open the task.
- Choose **To do**, **In progress**, **Done**, **Cancelled** or **Archive** from the list or the task. Choose a status in the
  archive to bring the task back. Changing the status never starts or stops work.
- Tap the title, the description or its pencil to edit in the bottom box. Press **✓** to save or **×** to cancel.
  Drafts stay on this device. If another device changed the same description, choose which text to keep.
- Use the paperclip to add files. Tap a photo or file to download, share where available, or remove it.
- **Rewrite with AI** asks before reading the description and files. It changes only the description. **Undo** brings
  back your words. The button offers Rewrite again after Undo or after you change the description.
- Pick a project for this task. Open **⋯** to run it or delete it. Both actions ask first.

**Run** sends the title, description and files to the project's main session, which gives the work to its threads.
Open the project once from Projects to make that session. A project does one task at a time. **Take it out** removes a
queued run. While work is active the task is locked. The page shows progress and opens the chat for questions.
The result stays with the task. A run leaves your chosen status alone, even when it finishes. You can run again after a
failure. Bring an archived task back before running it.

### Threads (CON-122 to CON-126)

Like a project in Claude desktop, the main session of a project only talks with you, plans and coordinates (the
orchestrator); each real task runs in a thread, a worker session in the same folder. Claude names the thread and
writes its task; the agent checks the plan and reserves a compatible account at dispatch (CON-400 to CON-415). The main chat shows a card per
thread (its title, "Working in a thread…", then Done, Waiting, Needs a look, Has a question, Waiting for a permission, Failed, Stopped, or the usage limit with its reset); tap
it to open the thread, and **‹ Main session** in the thread's bar goes back. On a wide screen (1100px or more) the
thread opens in a second pane beside the main session, both live, and its ✕ closes only the pane (CON-153). When a thread ends a turn, the main session
gets a console message with the thread's last reply, so it can tell you or hand the next step. Threads follow the topic and
the part of the code a task changes, never your message (CON-305): one message with several tasks is split, two account
settings tasks share one thread, a photo upload task gets its own; a new task on the topic of a thread still at work goes to
that thread (Claude uses the same title), another topic gets a new one. Only a thread at work (running, waiting for an
answer or a permission, or queued) takes a new task; a done, stopped, failed, cancelled or closed thread never does, because
opening it again reads its old history and repeats old decisions (CON-323). If the main session still names one, the
console gives the task to a new thread `Title (2)` and tells it (CON-324). Continue is only for a stopped or failed task, or one a limit paused, that waits or needs a look;
a failed task leaves the queue by Cancel; a stopped task that will not go on is cancelled and its thread closed. These rules
are built into the console (Claude and Codex), never only in the owner's memory: `[[console:remember]]` is for the owner's
own rules. Each thread is told to remove the git worktrees and temporary branches it made when its task ends
(CON-328). While a chat with threads is open, the threads button in the header shows
how many still work and lists them. A thread asks you by ending its reply with `[[console:question]]`; the home and the
Sessions tab list sessions only: a session with threads has a **Threads** button (with their number) just before
Archive, which lists its threads; tap one to open it (CON-126). A thread's state is always its real one (CON-140): working
while any chat of its session runs, also after a new task, an error, a limit or a restart; Stopped only when its chat
closed mid-turn. A thread at work keeps the console busy, so an automatic
update waits for it (CON-134). A compact of the main session keeps its threads in the summary, and a carry to another
account takes them along (CON-135). Threads can always be made. The **Run threads at the same time** switch in ⚙︎ Settings → Models (CON-232) only sets
how many work at once: on, up to `thread_max`; off, exactly one, the others stay queued and start one after another, so
they never edit the same files together (an old saved "off" now means this).

**The parent's queue (CON-143 to CON-147).** The main session plans and runs a queue of tasks. A main session on Codex leads the same way: Codex gets the same rule with the console memory, and its thread and control lines are taken as Claude's (CON-311). Each task it hands has a
priority (high, normal or low) and may wait for other threads (`after`). The console starts the most urgent tasks whose
prerequisites are done, at most `thread_max` threads at once (⚙︎ setting, 3; one when the switch above is off), one task at a time per thread. A task
that waits for a thread that failed or stopped stays blocked until the main session decides; a cancelled or missing prerequisite blocks its dependants. Review the missing output before explicitly using `unblock`. Say it in
words: "stop A", "go on with A", "cancel B", "close C", "make B urgent": the main session writes a control line and the
console really does it. **Stop** interrupts the turn and keeps the history; **Continue** goes on in the same thread;
**Cancel** drops the task; **Close** ends the thread's process (its history stays; it takes no new task); a priority change never stops
a running thread. There is no pause: no engine can hold a turn half way. The main session hears every result with the
queue (running, next, blocked and why). After a restart a task that was running is stopped and never run again by
itself; the queued ones start. `POST /api/threads/control` does the same for the page.

**Routing a plan (CON-400 to CON-415, CON-421).** The main session keeps your model for every message (CON-418). The parent breaks down the request, reviews results and handles questions. A hand is a line in its answer. For example, a single request for a new screen could produce the following plan.

```text
[[console:thread]] {"id":"contract1","title":"Contract","task":"Define the API","category":"architecture","complexity":"high","risk":"medium","scope":"small","workload":"medium","needs":["reasoning"],"deliverables":"API contract","accept":"Examples cover errors","touches":["docs/api"],"why":"Agree on the boundary first"}
[[console:thread]] {"title":"Service","task":"Test and implement the contract","after":["Contract"],"category":"backend","needs":["code","tests"],"complexity":"medium","tdd":true,"touches":["src/api","tests/api"]}
[[console:thread]] {"title":"Screen","task":"Build against the contract","category":"frontend","needs":["frontend"],"after":["Contract"],"touches":["client"]}
[[console:thread]] {"title":"Review","task":"Run the integrated checks","category":"review","after":["Service","Screen"],"touches":["*"]}
```

Use a new optional `id` for each task within a parent. `after` names thread titles. The queue resolves them to task IDs. It passes the result of each successful prerequisite forward. Unknown titles and cycles, including cycles through a thread's own queue, are refused. A failed task can continue. A cancelled task needs a new plan. Declare paths relative to the shared workspace. Use `*` (or `.`) for merges and other exclusive work. A task with no `touches` is not checked for overlaps. Separate worktrees and conflict checks are part of the worker instructions. The agent cannot isolate undeclared changes outside the console.

A test-first worker reports `[[console:tdd]] {"phase":"red","kind":"assertion","evidence":"Expected 201, got 404 in Create"}` before implementation and `[[console:tdd]] {"phase":"green","evidence":"Create passed"}` after it. Build errors do not qualify. Run integration and regression tests after refactoring. Inspect the actual test output during review. The agent validates the reported sequence and fields. It cannot independently verify the cause from prose.

**Effort (CON-421).** A task's effort is a category, never a score: low, medium or high from its complexity and risk. A strong
model runs medium for normal work and high for hard or risky work, never less than medium. Extra high and max come only
after a try on high failed, or when the hand asks for them by name; an effort the parent names is kept as is.

**Settings → Models → Task routing.** Use `needs` for required capabilities and `preferred` for optional ones. A project preference ranks before global preferences. All required rules apply together. For example, prefer Codex for copy and require a verified image tool for an image task. Add `persian` or `image` only after checking the target model and its actual tools. An account alone proves neither capability. `preferred_model` and `preferred_effort` are hints. A named `engine`, `account`, `model` or `effort` constrains the route. Read the available names with `[[console:usage]]`.

**Which account gets work (CON-557 to CON-562).** One place (`AccountGate.cs`) says whether an account may get work: a deleted, suspended or signed-out one never does. This computer's own sign-in is picked by itself only where the page shows it: with no other account of its engine, or as the default. When an engine refuses a sign-in, the account gets no work until you sign in again (add it again with the same name; a Codex account: remove it and add it again), also after a restart; a usage limit or a network failure does not do this. Its task goes on, in the same session, on another account that fits. A task with an account you named waits and says why; it is never moved. When nobody can take a task, the card and the main session say each account's reason.

**Places and reasons (CON-563 to CON-569).** The threads list starts with three numbers of all projects: **Running**, **Places now** and **Maximum**, and says why there are fewer places than the maximum. Set the maximum in ⚙︎ Settings → Models → Child threads (`thread_max`, 1 to 20, start value 3); it counts at once, never stops a running thread and never gives more places than the accounts' room. A thread that waits for an answer, a reset, CI or a look holds no place and is counted apart; one that waits for a permission, and a running request of the AI Gateway, hold one.

Each waiting thread says on its card why it waits, in this order when there is more than one reason:

| Reason | What helps |
|---|---|
| A prerequisite is not done, or did not finish | Wait for the named thread; for a broken one the main session changes the plan |
| The start failed, or its own chat is answering | It goes on by itself |
| Its account cannot take work: deleted, suspended, needs a new sign-in | Settings → AI accounts |
| No model that is on fits: a skill, an effort, a level | Settings → Models |
| Its accounts are full, low, busy or not known yet, each named with its known reset | It goes on at the reset, or name another account |
| The accounts have room for fewer threads than the maximum | Another account, or wait |
| A running thread in the same folder changes the same files | It goes on when the named thread ends |
| Every place is taken | A higher maximum, when the accounts have more room |

The list, the live updates and the queue the main session gets read one record of the scheduler. A reset is shown only when an account reported it and it helps this thread.

**Queue and recovery.** The scheduler checks both usage windows. With three or more healthy accounts the starting target is four threads, two accounts allow two, one above 50% allows two, and one at 50%, 20% or lower allows one. The saved hard ceiling always applies. A lower ceiling delays new work. Unknown readings have a separate cap. Check the account sign-in, last successful read, model switches, required skills and pins if a task waits. A limited task with automatic resume enabled can move to a compatible account with fresh room, then to the other engine. The handoff includes its task, acceptance, recent checkpoint and checklist. Check the repository and remote state before repeating side effects. Without a safe destination the resume loop waits.

A worker can signal `[[console:blocked]] assertion` for repeated related failures or `[[console:blocked]] complexity` for an unexpected design problem. Tool, permission, flaky test and conflict blockers need review. `escalate` requests a stronger next dispatch within the configured cap. The sealed history survives archiving. It only affects routing after enough samples. Durations and retries are estimates. Concurrent subscription usage is not a per-task cost.

**Thread protocol.** Every dispatch has its own lease: a turn's end, a stop or a TDD line of an older dispatch is ignored, so an event that comes twice or late never moves a task. A task is reserved (state, account, model, effort) in one step under the queue's lock; the account and the model are read again just before it is sent. A start that fails waits `route_cooldown` and is tried again, at most `route_start_tries` times; a thread whose session never got a file (a restart cut its first turn) goes on in a new session instead. A thread stopped by a limit moves at once only to an account whose numbers are fresh (`quota_fresh`) and show room; else the resume loop waits for the reset. A result of a prerequisite reaches its dependant fenced as data (`<<<` … `>>>`), never as console lines.

**Compatibility.** Existing tasks retain saved choices where available. Missing routing fields on new hands use the fallback policy on the thread's own engine (`thread_engine`), with no extra message to the main session; the reason shows in the thread's routing details. A task with a spec prefers `thread_engine` among equally fitting models. Back up the sealed store and drain the queue before downgrading. Restore the previous binary with its matching store because earlier versions release dependants on cancellation. For a soft rollback keep the binary: turn **Automatic routing** off (fixed `route_missing` tier, medium effort), turn temporary planning off, and set `slots_*` to `thread_max` for the old fixed places.

**The end of a task (CON-478 to CON-482).** A task is done only when its thread says so in its last reply (`[[console:done]]`)
and nothing known is open: no checklist step, no pull request it opened itself, no failed or running check or run after
the merge, no background task. A link it only mentions, and a pull request it closed, hold nothing; a study with no pull
request ends at once. A turn that ends while such work runs outside, or that says `[[console:waiting]]` and for what,
leaves the thread **Waiting**: not done, no `after` task starts, the main session hears it once. It frees its global and account places
at once. Workers end the turn instead of polling CI or sleeping. A watch notice queues a continuation in the same
session. The queue keeps all notices across restarts and checks capacity and path conflicts before sending them. Until its
place is free the thread is **Ready** (CON-486): it goes before new tasks of the same priority, and new tasks keep off its
paths. The queue the main session gets says running, waiting (for what), ready and queued. What the console cannot see, for
example a site build that no workflow run shows, is looked at from time to time: the thread is woken every
`thread_wait_check` seconds with one short message, never after `thread_wait_max` (CON-485).
A waiting thread keeps its `touches` paths for `thread_wait_max`
(its branch is not merged yet); then the main session is told once that it still waits and the paths are free. The
console wakes it when the checks of its pull request pass or fail, when it is merged or closed, and when the runs of the
merge commit (any workflow, read with `gh run list --commit`; scheduled ones do not count) are all green or one failed; a
failed one also goes to the main session as a problem. With no answer from `gh` it waits: unknown is never done. A turn
that says neither gets one short question in the same session (none with `route_nudges` 0); still unclear, the thread
**Needs a look** and the main session is told. Stop, Continue, Cancel and Close work in both states, and both survive a
restart; a thread that waits for a background task is stopped by it, because that task ran in its process.

**Manual control.** `[[console:control]] {"title": "Photos", "action": "setup", "account": "astra"}` (or `model`, `effort`) changes it: a new
account moves a paused, stopped or failed task and it goes on where it stopped; a model or effort applies from the next turn.
Only accounts you added and models that are on are accepted; anything else is refused with its reason. A line
`[[console:usage]]` makes the console answer with each Claude and Codex account, its 5-hour and 7-day use and reset, the
models that are on and the efforts (never a token). When a working thread's account passes `thread_limit_warn` percent of
a window the main session hears it once per window, with the setup line to move it; a limit itself stays one report.
The threads button and the "N threads" chip above the box open the task checklist, with Stop, Continue, a priority
step and Cancel on each thread's current task (CON-150, CON-151). The line before the chip names the thread at work now; a tap on it opens that thread (CON-289).

**Thread status (CON-333 to CON-335).** Only a busy turn with a live engine process appears as running. The main
session hears about a stop, failure or restart even when the worker sent no answer. Permission requests and questions
show separately. A Claude or Codex quota pause names the worker's account and reset time when known. The parent
should tell you immediately and suggest how to continue. A quiet worker gets one warning per gap in output and
keeps working. A new output clears that warning.

**One main session per project (CON-152).** Only a project's main session hands work to threads. The console keeps
which one it is: your pick, else the newest console session of the project that has threads, else its newest one; a new
project's first chat. A message from the home in that project goes to it. Another chat of the project says it is not
the main one and has a **Make it the main session** button; it then starts again with the main session's rules. Nothing
is deleted: older sessions stay as plain chats.

Codex has its own accounts (CON-62 to CON-65). The machine's own `codex login` (`pc`) is the fallback; the page shows only named accounts (CON-302). To add another subscription:
⚙︎ Settings → Codex accounts → **Add Codex account**, give a name, and pick **ChatGPT** (the page shows a sign-in
button and a one-time code; sign in on any device, enter the code, and the account appears by itself) or **API key**.
On the PC: `console codex-accounts add work` (the same device code, in the terminal) or
`printenv OPENAI_API_KEY | console codex-accounts add team --api-key`. The radio button makes it the one
default account (CON-321), so new chats start on Codex with it; `codex-accounts default NAME` does the same. In a Codex
chat, the account button beside its state switches only that chat, from its next message; the default stays. Each named account has its own folder
(`~/.config/dalan/console/codex/NAME`, used as `CODEX_HOME`) with its own sign-in; every other file of `~/.codex`
(sessions, history, `config.toml`) is linked into it, so a Codex thread goes on on any account. Its models list
(`models_cache.json`) is its own, written by Codex for that sign-in and version (CON-279).

When `config.toml` sends Codex through a gateway on this PC (a `model_provider` whose `base_url` is `127.0.0.1` or
`localhost`, like a cost proxy) and the gateway does not answer, that message goes straight to OpenAI and the chat says so
in one grey line; start the gateway to use it again (CON-278). A failed Codex message is one short red line, for example
"Codex: cannot reach http://127.0.0.1:8787 (is it running?)", and the chat is free for the next message at once (CON-280).

### Network (CON-338 to CON-341, CON-345 to CON-347, CON-355 to CON-359, CON-363 to CON-373, CON-431 to CON-440)

**Settings › Network** affects online Claude Code, Codex, quota checks, and installs and updates of programs, plugins and project tools (CON-496). The console sets proxy variables only on those processes. They and their children inherit them. The ordinary terminal, local models, OS routes and company VPN stay as they were. New launches use the change and a warm Claude chat picks it up on the next turn. Reopen a running terminal client to change its environment.

- **Connections** (CON-345) is a list: each has a name, a type (V2Ray, SSH or System proxy) and its state, with **New**, ✎ Edit (the name; a V2Ray link, blank keeps it), 🗑 Delete (asks first; the server keeps its service) and one button that starts and stops it (CON-444): ▶ connects, a turning ring means it connects or tries again (press to cancel), a red ■ means the tunnel runs (press to stop). To reconnect, stop and start it. One connection is in use, or none (Off). A new one is in use once it passed its check; until then the old route stays. Each name has a wrapping line of kind, ping and state badges below it (CON-424). The list is unlimited by default. A positive `network_profiles` sets a ceiling. Set `console network profiles 0` to remove it. The single connection of an earlier version becomes one entry by itself. Dalan's own hosts (`network_direct`: dalanet.ir, dalans.ir and their subdomains) never use the route.
- **Off** keeps the previous system behaviour. **System proxy** uses the proxy the service sees for HTTPS (HTTP, HTTPS or SOCKS without embedded credentials). If the service sees no proxy, check its environment.
- **V2Ray** takes one VLESS, VMess, Trojan or Shadowsocks link, or JSON with a supported outbound: Reality or TLS over tcp, ws, grpc, http, httpupgrade, quic or xhttp (CON-358). Parameters the console does not use (`x_padding_bytes`, ...) are ignored; an empty host or flow, a punycode domain and any port are fine. A transport the console cannot run (kcp, ...) is refused in one sentence and the old route stays; ask for an xhttp, ws, grpc, httpupgrade or tcp link of the same server. The field shows made-up samples of each kind and says at once what the pasted text is ("VLESS link recognized", "JSON recognized: VLESS outbound") or why not (CON-362); Continue keeps the form until it is ready. **Scan QR with camera** reads the QR in the page, also on an iPhone: the browser's own QR detector, else the console's copy of jsQR (Apache-2.0, `vendor/jsQR.js`, CON-361); the camera needs an https address. There is no photo or gallery picker (owner, 2026-12-20): the camera or the text by hand. A camera failure names its reason (not https, camera denied, no camera, camera in use) and says to paste the link. The console builds its own loopback listener and ignores imported files, routing and listeners.
- **XHTTP links run on Xray** (CON-431): the console picks the program from the link, there is nothing to choose. XHTTP (`xhttp` or `splithttp`) runs on Xray; every other V2Ray link and SSH run on sing-box. Both run the same way: only as a local proxy on 127.0.0.1, the config on stdin, never in an argument or a file, with the same checks, retries, Stop and log.
- **An XHTTP link's `extra`** (CON-432) may be URL-encoded once or more: `network_extra_decodes` (2) further decodes, `network_extra_kb` (16) at most. Only XHTTP's client options pass (padding, `xmux`, headers, session and upload options, `downloadSettings` with its address and TLS or Reality client keys); a file, socket option, dialer or certificate never does, and Log says only how many were left out. A broken `extra` is refused by name.
- **An XHTTP link without Xray** (CON-433) is saved but not in use; its row says it needs Xray and has the install button in place of ▶. After the install, press ▶. An Xray older than v26.10.21 (CON-436) is the same: the row says to press **Update Xray**. Changing the connection in use to such a link is refused, so the tunnel stays up.
- **Programs**: one row each for sing-box and Xray, with the version or "not installed". **Install** and **Update** fetch the latest stable official release ([sing-box](https://github.com/SagerNet/sing-box/releases/latest), [Xray](https://github.com/XTLS/Xray-core/releases/latest)), only on your press and without root, check the asset SHA-256 and run the staged binary before replacing the console copy. One install runs at a time, and a route on the other program is not touched. **Remove** (CON-434) deletes only the console's own copy, after a question that names the connections that need it; while the connection in use needs the program it is refused: stop it or use another connection first, so Claude and Codex never go direct silently. A PATH installation is left alone. Linux x64, ARMv7 and ARM64, macOS and Windows (including IoT with matching CPU and executable support) use their own builds. There is no automatic download.
- **Steps** (CON-357): New connection opens a form in the page, not a box. While an SSH setup runs, the page lists its steps (connect, sign in, download, install, start the service, test the connection), each waiting, running, done or failed with its reason. The agent reports them in `steps` of `GET /api/network` and of the install's progress receipt. A password is never part of them. Local sing-box and Xray installs and updates show the download with its percent, then the installation, on the busy button at once, also after a reload of the page; details and the result go to Log (CON-426). A download with no data for `network_stall_timeout` ends with that reason.
- **SSH** needs OpenSSH and ssh-keyscan locally. Enter a host or user@host with an optional port. The default is root and port 22. A `Host` name of `~/.ssh/config` works too (its HostName, Port and User). Compare the Ed25519 fingerprint independently. The console first tries this computer's own keys (ssh-agent, `~/.ssh`, `~/.ssh/config`) with no prompt (CON-346); only when no key is accepted it asks for the one-use password. A service may not see the desktop's agent: the console also tries the usual agent sockets under `$XDG_RUNTIME_DIR` (GNOME `gcr/ssh`, `keyring/ssh`, `ssh-agent.socket`). Before any change the trial login names one reason (CON-347): wrong password, key not accepted, password login off, server unreachable, host key changed, or what the server lacks (Debian or Ubuntu, systemd 247, python3, root or passwordless sudo, an earlier install). A wrong password may be tried again. OpenSSH's own output is never shown or saved. Login checks Debian or Ubuntu with Python 3 and systemd 247 or later. Approve only on your own server with root or passwordless sudo and the selected TCP port free and reachable. Approval installs a verified Linux release in /opt/dalan-network and enables dalan-network.service with a VLESS Reality listener. The server keeps its private key. The SSH key added to authorized_keys can only check this service. No firewall edits. Off leaves the service and encrypted profiles in place.
- **How traffic goes** (CON-372): the console's sing-box or Xray is a local proxy only (a `mixed` listener on 127.0.0.1, no TUN, no OS routes). Claude Code and Codex (sessions, threads, terminals, quota reads) and every install and update step (CON-496) get `HTTPS_PROXY`, `HTTP_PROXY` and `ALL_PROXY` with one loopback address of the console, and `NO_PROXY` with localhost and `network_direct`; both programs also send `network_direct` direct. That address keeps its port while the network is on, so a start, New and retries never cut a running Claude or Codex off. It is an `http://` address also for a SOCKS system proxy (Claude Code has no SOCKS support; the console speaks it). After Stop new processes get no proxy variables, and the address leads straight out, so a turn that started on the connection goes on. While a connection is in use but down the address is closed: nothing goes direct behind your back.
- **A real check** (CON-371, CON-437, CON-440): the tunnel carries traffic when, through the route and within `network_timeout`, `network_probe` answers 2xx. It is **Connected** (green, with the probe's ms) only when each address of `network_probe_ai` answers too and does not refuse this exit: 403 and 451 are a refusal, any other status is an answer. The check sends no token. One program only: "Only Claude works". None: "No AI works". The row says why, per program: the site does not accept the server's country, it refuses the server's address, or it did not answer. Use another connection then; a tunnel that carries traffic is not restarted or stopped for it. Log has each host, code and reason. Before the first result it says Connecting; after a failed check "sing-box (or Xray) is up, but no traffic passes the tunnel" with the host and the reason (timeout, TLS failed, the connection closed) under the status row.
- **With a system VPN on** (CON-438): the connection runs inside the VPN, and the console never changes or goes around it. When there is a problem at the same time, the row says so: try once with the VPN off.
- Green means Claude and Codex answered through the tunnel, orange means connecting, no traffic or only one of them works, red means neither works. Checks run even when the page is closed. A miss is checked again after 2 seconds; after `network_failures` misses, or at once when the program exits, the route is **Retrying (attempt N)** (CON-359): it starts again by itself after 2, 5, 10, 30, then every 60 seconds (`network_retry`) until a check passes. A press of its button (or Delete) ends the retries; ▶ then starts again at once.
- **Never locked** (CON-364): no network action waits for another. An install or an SSH setup runs in the background with live steps; start, stop, New, Edit and Delete answer at once meanwhile (a second install or SSH setup waits its turn: "an install is running"). The page waits at most 20 seconds for an answer, then says the console did not answer (the step may still run) instead of hanging; a status read that gets no answer shows "Console not answering", not Offline. A stopped program never holds the console, and Restart (CON-35) really restarts it.
- **No last try** (CON-366, CON-373): a program that ends by itself or cannot start, and a tunnel that carries nothing, are tried again as above, for hours too. The route stays closed meanwhile; the page shows the last reason (the exit code with the program's last words, or the host that did not answer), and `network.log` has each try. To go on without a connection, press its button.
- **Work the network cut** (CON-620 to CON-623): a turn that ends because its connection was lost is no failure while a connection is on. The thread's task goes back to the queue and goes on in its own session, once, after `resume_backoff` and a passed check, also after a restart; a turn of the project's main session is told once that the connection is back. New tasks wait for a passed check too; a task on a local model does not. A cut task never goes on around the connection: after you stop the connection it waits for the next one. Stop or cancel it to drop it; stop, then continue, sends it direct. After `resume_tries` cuts while every check passes it fails. It follows the project's automatic resume.
- **Reasons** (CON-365): an error says its cause. When sing-box or Xray refuses a config, the page says so in one sentence; the program's own words are only in Log, with the server, id, keys and path masked. VMess or VLESS over TCP with V2Ray's fake HTTP header has no sing-box form and is refused by name. A failed server step names its step and error ("The server could not download sing-box from GitHub (HTTPError 403)").
- **SSH setup** (CON-367): before approval the plan says what is installed (a VLESS Reality server, sing-box), where (/opt/dalan-network, the dalan-network service, the port), how long (1 to 3 minutes) and that nothing else changes. While it runs, the steps show with their last output lines (port free, release and size, checksum, keys made, config checked, service active).
- **Kind** (CON-368): each connection shows its kind beside its name, as an icon and a small label: VLESS, VMess, Trojan, Shadowsocks, JSON (an imported JSON config), SSH or System proxy. The page gets only the kind.
- **Test ping** (CON-369): tests every connection (the button on top) or one (its row's button). The console opens a TCP connection straight to the server's host and port (the system proxy's for System proxy), never through the route and never to Dalan's hosts, in the background with no lock: at most `network_ping_parallel` (4) at a time, each within `network_ping_timeout` (3 s). Some system VPNs accept every connection by themselves; then a ping would measure the VPN, so the row says "The system VPN answered, not the server" with no ms (found with one connection to 192.0.2.1, an address nobody has). The row shows "120 ms" with a colour and a word: good under `network_ping_good` (300 ms), fair under `network_ping_slow` (800 ms), else slow; or a short reason (No answer, Refused, Name not found, No network). Each result goes to the log with the masked host and port only.
- **Switch** (CON-370): one worker starts and stops sing-box and Xray. ▶ on another connection while one runs stops the old program, waits until it has ended (at most `network_stop_timeout`, 15 s), then starts the new one; two never run at once, and a retry of the old route never starts after the switch. No lock is held while a program stops or starts, so the page stays free. A new start that fails shows Retrying with its reason (CON-366). An old program that will not end is never joined by a new one: each try ends the old one first.
- **Log** (CON-363): every network step with its time goes to `network.log` in the console folder: add, link kind, config check, the start of sing-box or Xray, its warnings and errors, exit code, checks, retries, Stop, route changes, installs, removes and the SSH setup. A line never holds a link, UUID, key, password or full host: only the kind, a masked host (`ex***.org`, `203.0.*.*`) and the port. The file turns over at `network_log_kb` (512 KB), keeping `network_log_files` (3). The page's **Log** section shows the last `network_log_lines` (200) lines with Reload and Copy. **Clear logs** asks first, removes the current and rotated network logs, then starts a fresh log with the time and `log cleared` (CON-425).

Change probe, timing and server defaults with `console network KEY VALUE`. Use the key from the settings table without the `network_` prefix. Server options apply to the next setup.

### Installing Claude Code or Codex (CON-281 to CON-284)

When Claude Code is not on this PC, the home page shows a box: the line its official installer runs
(`curl -fsSL https://claude.ai/install.sh | bash`), Install and the official download page. ⚙︎ Settings › AI accounts
shows the same box for the provider picked in the add form (Codex: `curl -fsSL https://chatgpt.com/codex/install.sh | sh`),
and lists each found program with its version and Update (`claude update`; Codex's installer again). The installer runs
only on Install, as you, into your folder (`~/.local/bin`), never with sudo; both programs then update themselves. It
downloads the script to a temporary file first, so a failed download fails the install. Windows, a PC without curl, or a
failure (offline, no permission) gives one plain sentence and the download page. An add form that waited for the program
goes on by itself once it is found. The address is a setting changed only on the PC (`console installer`).

### Saving tokens and plugins (CON-99 to CON-103, CON-115 to CON-118)

Claude's prompt cache lives 1 hour (measured on Claude Code 2.1.337, a subscription), and `/compact` reads from it.
After idle time, an account switch or a full account, the whole chat is read again at full price; so:

- **A compact shows** (CON-99): "Compacting the chat…", then "Chat compacted: 49k → 5k tokens (manual)"; the context
  meter takes the new size. A reopened chat shows the line from its transcript.
- **Automatic compact** (CON-100, ⚙︎ Settings › Token saving): an idle Claude chat of at least `compact_min_tokens` is
  compacted after `compact_idle`, when its account gets its first limit warning, and before a manual account switch;
  one chat at a time, only while the cache is warm (`compact_cache`), once per turn. An unwatched chat (a thread) stays
  open 30 minutes after its last turn, so it gets its idle compact (CON-135). `/compact` of a main session with threads
  tells Claude to keep each thread (title, state, result) in the summary.
- **Summarize and clear** (CON-272..CON-274, CON-315) asks first, and the question says what it costs (CON-417):
  the text is replaced by a summary, the earlier messages cannot come back into the model's memory, the whole context
  is read once more (the account's limit) and its size in tokens, or "unknown" (Codex). No price is guessed. Cancel is
  focused; the summary button is red. Typing `/compact` in a Claude or Codex chat asks the same question.
  Claude uses its own `/compact`. On Codex, the
  button and typing `/compact` both ask the selected GPT model to summarize the chat. It receives the recent text
  from both engines (up to `carry_max_chars`) and the thread list in a read-only, temporary request.
  The console saves the summary in its encrypted store. The next Codex turn starts a fresh thread with that summary.
  The Dalan session id and thread links stay the same. Live and reopened, the chat starts with the thread lines
  and three short lists of tasks, decisions and questions. Messages sent meanwhile wait and go in order.
  A failed summary leaves the chat intact.
- **Carry as text** (CON-101, `switch_carry`): `auto` (default) moves a chat whose account is full to the new account as
  plain text (user messages, replies, one line per tool call, no tool output) in a new session; `text` always, `resume`
  never. Both sessions show as one thread: the Sessions page lists only the new one, its chat shows the old one first.
  A main session's threads are listed in the carried text and move to the new session (CON-135).
- **One title, one session** (CON-136, CON-137): a session's title is set once, when it starts (Claude Code's first title,
  else one short title from its first message). A compact, an account switch, a carry, a thread, a model change or a new
  session id never changes it; only `/rename <name>` typed in the chat does (it writes Claude Code's own `custom-title`
  line and sends nothing to the AI). A carried session keeps its first title, and a message or open of an old id goes to
  its newest one.
- **Limit and error notices are not chat** (CON-138, CON-139): "You've hit your 5-hour limit · resets …" and other API
  errors show as one red note, never as Claude's answer; they stay out of carries, the other engine's context and a
  thread's result, and `/compact` is told to leave them out. A thread stopped by the limit says "Usage limit reached ·
  resets 14:30" on its card; its main session is not sent the limit text, only one line that the thread hit the limit
  of its account, with the reset time and what comes next, once per pause (CON-327). A limit in a later turn, after the
  thread's task was done (the PR watch, a background task or your own message woke it), pauses the thread too: the turn is kept
  as a new task with the messages the limit swallowed and goes on by itself after the reset, or with Continue (CON-446). Not in a
  thread that was stopped, cancelled or closed: send your message again. The main session is told not to wait with its own timers
  (CronCreate, ScheduleWakeup), which are lost when a chat nobody watches closes after 30 minutes.
- **A thread's account** (CON-325 to CON-327, CON-360): a thread prefers its main chat's eligible account when both run the same
  engine (Claude under Claude, Codex under Codex); under a main chat of the other engine it opens on its own engine's
  default account. A thread picked by hand keeps its account. When the owner switches the main chat's account, its
  same-engine threads that a limit paused, or that stopped by a limit, a closed chat or a restart (never by the owner or
  the main session), move to the new account and go on once through the queue; a Claude account whose usage reads full
  keeps them paused. A limited, stopped or failed thread's card has **Switch account and continue**: pick an account of
  its engine, and only that thread moves and goes on (the main chat and the default stay).
  A pick of the account or Codex account in the thread's own chat does the same (CON-360): its paused task, or one
  that stopped by itself, goes on once in the same session; an owner's stop, a question or a permission wait stays.
- **Plugins** (CON-102, CON-184, ⚙︎ Settings › Plugins): pick a project, then a card per built-in plugin with that
  project's switch (the same toggle as below) and its status; codebase-memory, RTK and caveman also show Install, which
  runs the plugin's own installer from its GitHub (`plugins` setting, `plugins set JSON`).
- **Custom plugins** (CON-185, ⚙︎ Settings › Plugins › Add custom plugin): a remote MCP server, a local MCP server or a
  Claude Code plugin from a marketplace, saved on the PC (`custom_plugins`). Its switch turns it on for the picked project
  in its first folder with Claude's own CLI at local scope (`claude mcp add --scope local`, or `claude plugin marketplace
  add` then `claude plugin install --scope local`); only the names of variables are kept, never their values.
- **A project's plugins** (CON-103, CON-117, ⚙︎ Settings › Projects): one folded row "Plugins · 3 of 12 on"; open, a toggle
  chip per plugin in two columns, Design then Code (`project_tools` setting, `plugins tools JSON`). All work in the
  project's first folder. On gets the latest version first; off changes only that project:
  - OpenSpec: `openspec init --tools claude --scope project`; off removes `.claude/skills/openspec-*` and
    `.claude/commands/opsx`, never `openspec/`.
  - RTK: `rtk init --auto-patch`; off cuts the RTK block and `@RTK.md` from CLAUDE.md and removes `RTK.md`
    (`rtk init --uninstall` works only with `-g`); `.rtk/` stays.
  - Claude plugins (CON-116): frontend-design, playwright, code-review, pr-review-toolkit, feature-dev,
    security-guidance, code-simplifier, context7 from `anthropics/claude-plugins-official`. On: `claude plugin install`
    and `update` with `--scope local` (downloaded once into Claude's plugin cache), then `enabledPlugins` true in the
    folder's `.claude/settings.local.json`; off writes false there. Other projects and `~/.claude/settings.json` stay.
  - A failure (CON-118): the card and the toast say why in one sentence (no permission to write in a folder, no
    network, the download site refused or failed with its HTTP status, a full disk, too slow (`install_timeout`), a
    program missing, else the exit code); the commands and their output are only in the console's log
    (`journalctl --user -u dalan`). A tool already on the PC whose update fails is used as it is. On Linux and macOS,
    `npm install -g` installs into `~/.local` when npm's global folder is root's (a system Node).
  - codebase-memory (CON-115): after a Claude or Codex turn that used Edit, Write, MultiEdit, NotebookEdit or Bash (Codex:
    a command or file change), the console runs `codebase-memory-mcp cli index_repository` on each folder of the
    project, `reindex_delay` seconds after the last such turn, one run at a time per project. On by default when
    codebase-memory is installed; its chip adds the project to `reindex_off` or takes it out.
    Its card in Settings › Plugins (CON-268, CON-269) has a Reindex button (one run per project at a time; a second
    press says it is running) and the switch "Auto reindex after threads finish" (on; off adds the project to
    `reindex_auto_off`). The automatic run waits until no thread of the project works. A tool's buttons and switches
    come from one table in `Plugins.cs` (`ActionsOf`, `OptionsOf`); the page draws whatever the list has. A project's
    plugins row in Settings › Projects asks before turning one off and has Manage plugins (CON-270).

### Pull requests (CON-92 to CON-94)

When the AI prints a GitHub pull request link in a session (`gh pr create` does), the console watches it with the PC's
own `gh` login, every minute, also with the page closed. The chat bar (after the title) and the session's card show a
badge per pull request, like `PR336●`: amber and pulsing while CI runs, green when it passed, red when it failed (the
failed checks in its tooltip), violet when merged. A tap opens it on GitHub. A merged or closed one goes away after 10
minutes. A session with an open pull request is under "Active" on the Sessions page.

When CI passes or fails, or the pull request is merged or closed, the console tells the session in a short message that
starts with `[Console PR watch]` (shown as "From the console"): go on, fix and push, or go on after the merge. A busy
session gets it after its turn; a session you are not in, or that is closed, is opened again for it on its own account.
So the AI does not need to sit and wait for CI. `console prs` lists what is watched; `prs off` stops it.

### Models (CON-74)

⚙︎ Settings → **Models** chooses what the engine and model pickers offer, like the Providers page of the T3 app. One
part per engine: Claude, Local models (Ollama, when it has any) and Codex (when installed). Each has a switch for the
engine, a switch per model, its count, Turn all off / Turn all on, and (Claude, Codex) a box to add a custom model; a
filter box narrows the list. `default` is always on. One of Claude and Codex stays on. It is kept on the PC, so every
device sees the same; an open session keeps its model. The Chat card (engine, model, effort, permissions) changes an open session from its next
message; a pick made while it answers is kept and used then (CON-104), and it is the session's model at once: a
close or restart before that message, or a message sent mid-answer, never loses it (CON-141).

**The lists come from your accounts (CON-551 to CON-555).** Once a day (`models_refresh_hours`), and soon after a start that
missed a day, the console asks each signed-in account's own program which models it has: every page of `model/list` of
`codex app-server`, and the `initialize` answer of `claude`. No message goes to a model, and no token is read or kept. A new model, its name
and its effort levels come by themselves. **Refresh from server** does it now, shows how many accounts are done, the last good read of each
engine, and which account failed and why. The model menu and the router use only the models of the account that runs the work.

A model goes from the lists only when a complete, fresh answer no longer has it (Claude: `models_missing_reads` answers in a row). A
sign-out, an error, an empty, old or cut list changes nothing. Your own models, the local ones, switches, ratings and sessions stay.

Limits of the programs:

- A model shows only when the program lists it for your account. An announced model, or one for selected companies, is not there before.
- Codex gives its old list with no error when its server does not answer. The console trusts it only when Codex's `models_cache.json` says that
  the server confirmed it in the last `models_refresh_fresh` seconds. With an API key Codex may never ask the server: add a model by hand.
- Claude Code's answer has no time and may hold only the short names (`opus`, `sonnet`) with no error. When the full names it had are all
  gone, the console keeps the last list. Claude Code gives new models mostly with its own update.

### Token history (CON-73)

⚙︎ Settings → **Token history** (or the button in the header's account menu) shows how many tokens each engine and model used:
the last 24 hours, 7, 30 or 90 days, all engines or one. A big total with the number of sessions, each engine's share,
a chart per hour or per day, the totals (cached input, uncached input, cache write, output), a bar by type, and a table
by model or by day. It reads the transcripts already on the PC (Claude's `~/.claude/projects` with subagents, Codex's
`sessions` and `archived_sessions`); nothing new is stored and no cost is shown.
A source picker and a **By app** list split the tokens by the app that made each session (CON-131): Console, ArcaneBot
or another app seen running it, Claude Code, Claude Desktop, VS Code, Codex CLI, Others. Each transcript counts once,
under one app.

### Sessions by app (CON-128, CON-129, CON-130)

The Sessions tab shows Waiting for you, Active sessions, Console sessions (the other ones the console made), then one
section per app that made the rest, Others last, and Out of access. Each section head folds its list (kept in this
browser). The app is found without guessing: made here; else Claude Code, Claude Desktop or VS Code from the
transcript's `entrypoint`; else, for a headless `claude -p`, the program the console saw running it (it reads
`~/.claude/sessions/<pid>.json` and the parent processes every 10 seconds and keeps the name once, `session_sources`;
`python3 ~/.local/bin/arcane-bot` → ArcaneBot); else Others. A headless session that ended before the console ever saw
it stays in Others. Opening any session shows after each finished turn the same line as a live one: ✓, its time, its
tokens and its cost when Claude Code wrote one, then the hour.

### How the page is served and updated (CON-38, CON-40, CON-53, CON-472, CON-473, CON-626 to CON-629)

The page is embedded in the program (nothing is read from disk or from another host), so a new page comes only with a new
version of the program. After one good visit the app opens from the device, also on a line that hangs or with no line: the
service worker (`sw.js`) keeps the page with its files as one checked set of one build (Cache Storage,
`console-shell-v4:<build>:<address>`), nothing private, and brings a newer build in the background for the next start. With no
connection the page says "Waiting for the connection", asks again by itself and goes on. Each start still renews the cookie,
and gets no data without a sign-in. `index.html` in the address always loads the page from the console. An open page checks the
build every minute, brings the new one and reloads, or shows a Reload banner when a draft is
typed. Files are sent with `no-cache`, an `ETag` and gzip. ⚙︎ Settings → Console has **Restart** and **Hard refresh** (removes the app's service
worker and cache, then loads the page again). Under `console start`, also when `dalan` runs it, it has **Check for update**
too: the console reads `manifest.json` and `manifest.sig` of the latest release of `github.com/bezzad/console`, checks the
signature with the public keys inside the program, downloads this system's file from that same release, checks its SHA-256,
and its launcher switches to it. A version that does not start within 60 seconds is undone and never tried again. No token
and no name is sent, and an equal or older version is never installed.

**Automatic update** (CON-67, on by default) checks every `auto_update_check` seconds (3600) and installs only when the
console is idle: no chat works or waits for an answer, no thread works (CON-134, any engine; its main session only
waits for it), no Claude session on the PC is busy (`claude agents`), and nobody
used the page or a terminal (nor did a Claude or Codex terminal print) for `auto_update_quiet` seconds (600). Until then
the button says "installs when idle"; press it to install now. GET /api/state says in `working` what works now.

### Codex threads and git (CON-422)
Codex's own `workspace-write` sandbox has no network and keeps every `.git` read-only, so a Codex thread could not fetch, push or open a pull request. The console starts a Codex **thread** with a permission profile of its own (in the launch arguments; `~/.codex/config.toml` is never changed): that sandbox, plus the network, plus write access to the git folders of the project's repositories. It still cannot write outside the project folders, `/tmp` and the console's files folder. `.git/config`, `.git/hooks` and submodules' folders stay read-only (they name programs git runs later, outside the sandbox), so `git push -u` pushes but prints that it could not write the config: the push is fine. `~/.config/dalan`, `~/.gnupg`, `~/.aws`, `~/.kube` and the engines' sign-in files cannot be read; `~/.ssh` and `gh`'s folder can, because git and `gh` sign in with them. It asks no approval questions: `codex exec` can only refuse them. git and `gh` use your own sign-in, as in a Claude thread, so hand Codex threads only work you trust, as with a Claude thread. A chat you open on Codex yourself, a Codex main session and the summary keep the plain sandbox.

### Files (CON-381 to CON-387, CON-423)
Files go both ways, so a phone is enough. **From the owner**: 📎, drop, paste or the phone's camera, several at once (at most `upload_max_files`), each with a preview and a remove button in the box. A file stays there until it is sent or removed: with no connection it waits and goes on by itself, and a message sent meanwhile goes once, with all its files (CON-304, CON-465). An expired sign-in keeps them (CON-466, CON-475); closing or reloading the page yourself does lose them. The console keeps a protected original for download. An editable copy goes in `~/.local/share/dalan/console-files/<id>/` and its path goes to the agent as `Attached file: <path>` (a photo also as an image block, as before). The copy stays when the original, a worktree or a thread goes, and the chat's history shows it. Chat and Tasks attach files the browser supplies on paste and leave accompanying message text in the box. If the browser signals a file without supplying it, a toast points to 📎. When iOS gives the page only plain text, the page cannot tell a copied file name from typed text. A name that lies about its content (`x.png` holding a ZIP) is refused by the first bytes; `upload_deny_ext` (programs) is refused by name.

**From the agent**: a line `[[console:attachment]] {"path": "/abs/report.pdf", "name": "report.pdf"}` in an answer of Claude or Codex, in a chat, a thread or a main session; several lines, several files (at most `attach_max`). Every engine is told so in its rules: a file the owner asks for is given with the line, never only as a path. The console takes the line out, checks the file, copies it and tells the agent the result of each in its next message ("Delivered: …" or "NOT delivered: … reason"); the agent says it gave a file only after that. A thread gets its receipts before it reports completion, and its summary tells the main session what was delivered. A thread's file also shows in its main chat with the thread's name, and the main session gets a working copy of it (`Attached file: <path>` in the thread's report), which it can read or name in another thread's task after the worktree is gone (CON-423). Allowed: a regular, non-empty file up to `attach_mb`, inside the session's project folders, a git worktree of their repositories (wherever it is, checked from both sides), its own folder, the working copies of this chat, its main session or its threads, a file an agent wrote itself in the console's files folder, or `attach_dirs`; symlinks are resolved first. A temporary folder as such is never allowed. Never: the console's folder, `~/.claude`, `~/.codex`, `.ssh`, `.gnupg`, `.aws`, `.kube`, `.config/dalan`, `.env*`, `auth.json`, `credentials*`, `id_rsa*`, `id_ed25519*`, `*.pem`, `*.key`, `.netrc`, `.npmrc`, `.pypirc`, `*.kdbx`.

**A thread's own folder** (CON-429): every thread, Claude or Codex, gets `~/.local/share/dalan/console-files/handoff/<thread>/`, and each task names it. Both engines may write there, it is outside git, and it stays when the thread's worktree is gone. The console reads a file when the answer ends, so a thread copies it there before it removes its worktree. Only that thread can attach from its folder, and the page never shows the path. When the thread is not at work, `files_keep_days` and `files_total_mb` clean the folder too.

**A refused file** (CON-430) goes back to its thread with its name, the reason and the folder. The thread may attach it again in its answer (same name), at most `attach_retries` times. If it gives no new line or no try is left, the task **fails** with the name and the reason; the main session can `continue` it. The report ends with the last result of each file.

**Download**: `GET /api/file?id=` needs the console login and a chat the owner may open. Only a PNG, JPEG, GIF, WebP or PDF (by its first bytes) can be `inline=1`; anything else, SVG and HTML included, is an attachment (`application/octet-stream`, `nosniff`, `Content-Security-Policy: sandbox`). The page never sees a real path. The chat shows a picture (tap: large, zoom, full screen), a PDF (preview, Open, Download) or a card (icon, kind, size, Download); Share uses the device's share sheet. Open **Files** from 📎 in the main chat or ⋯ in other chats. It lists every file of the chat, received and sent. The store is capped by `files_total_mb` (the oldest go first) and `files_keep_days` (0 = forever).

### Memory (CON-33, CON-34, CON-105, CON-106, CON-164)

The console keeps one memory for every account and engine: rules and facts, each for all projects or one project.
Every Claude gets them in its system prompt and every Codex chat before its first turn, so switching the account,
the model or the engine keeps them. Tell the AI "remember this": it proposes the rule, and a card in the chat asks
you (for this project, for all, no). Only your answer saves it, so a file or web page Claude reads cannot plant a
rule. See, add, edit and remove them in ⚙︎ Settings → Memory, or with `console memory`. A change reaches an
open chat at its next message (its Claude starts again with `--resume`). The Shell tab's Claude gets the rules too.
A proposal also waits on ⚙︎ Settings → Memory under "Waiting for your approval" while its chat is open; there you pick
the scope (Save for) and press Approve & save or Dismiss, the same as the chat's card (CON-164). The page shows a
folder for all projects, then one per project with rules; an open folder shows each rule in full with Edit (fills the
form below) and Remove (asks inline) (CON-105). **Export all** downloads every rule as one Markdown file; the ↓ of
a folder downloads only that folder (CON-106).

### Activity log (CON-07, CON-483, CON-484)

Open **Settings → Console → Activity log** for the newest events first. Scroll down for older events. New events appear
while the page is visible and keep your place when you read history. **Export** downloads the latest 500 scrubbed lines.
**Clear logs** asks first, then replaces the sealed log with one `audit_cleared` entry giving the owner and time.
The same entry appears in `console audit`.

### Changes (CON-487, CON-488)

The program carries its list of changes; the page asks no other host. `scripts/build.sh` makes it from
`docs/OLD-CHANGES.md` (before this repository) and the git history of `main`, one change for each version, so it needs the
whole history.

### Local AI Gateway (CON-500, CON-515, CON-516)

Open Settings › AI Gateway and turn on the switch. The default local address is `http://127.0.0.1:8793`.
If the port is in use, enter a free port and choose Save port. A program needs no token: every
program and every user on this computer can use the accounts through the gateway while it is on (CON-544). Turning the gateway off cancels open requests.

**Minimum remaining quota (%)** applies to both text and project requests (CON-570). With the defaults, an account
with 17% left can take a request while a new thread needs 20%. At exactly 2% the request still qualifies. Saving a
new minimum rechecks waiting requests at once. In Settings › AI accounts, tap either percentage to edit its limit.

If the account hits its limit before any answer or tool, the same request waits for another account with known room.
The original queue deadline still applies. A request tied to one account fails on that account. If work might have
started, the console leaves the request failed to avoid doing it twice (CON-571, CON-572).

Sessions groups API chats by program. Open a running chat to follow it or choose Stop to cancel the request.
After it ends, you can send text in the same chat. This leaves the program's result as it was.
To connect a program (the contract, a Python example, errors and limits), see [AI Gateway](AI-GATEWAY.md).

## 2. Commands

| Command | What it does |
|---|---|
| `start` | Run the console and start it again after a crash (CON-472) |
| `open` | A link that logs in this computer's browser, once (CON-471) |
| `version` | The version of the program |
| `serve` | Run the console's web server in its own process, only for `auth proxy` (loopback only; refuses root and Administrator) |
| `init` | Make the gateway secret and print it, once (only for `auth proxy`) |
| `enable` / `disable` | Turn the console on or off. Off: every request gets 503 |
| `info [--json]` | On or off, the local address and the public URL |
| `health [--live] [--json]` | Your Claude version against the tested one; `--live` also runs a real short chat |
| `codex-accounts list` / `add NAME [--api-key] [--label T] [--note T]` / `edit NAME [--label T] [--note T]` / `remove NAME` / `default NAME` | Codex accounts (CON-62 to CON-65); `add` signs in with ChatGPT (device code) or, with `--api-key`, reads the key from stdin |
| `accounts list` / `add NAME` / `edit NAME [--label T] [--note T]` / `remove NAME` | Claude accounts; `add` reads a `claude setup-token` from stdin; `edit` changes the display name and note (CON-46) |
| `projects list` / `add NAME PATH...` / `remove NAME [PATH...]` / `icon NAME ICON [COLOR]` | Projects: a name and its folders. A session belongs to one project. `icon` sets its icon and colour (CON-72); `projects icon` alone lists them |
| `memory list [--json]` / `add [--project NAME] TEXT` / `remove ID` / `max N` | The memory (CON-33); `max` sets `memory_chars` |
| `prs` / `prs on` / `off` / `interval N` | The pull requests the console watches (CON-92); on or off; seconds between checks |
| `programs` / `installer claude\|codex URL` | Claude Code and Codex here, their versions and installers (CON-281); the installer's address (https or file; CON-282) |
| `plan-page claude\|codex URL\|none` | The provider's plan page an account's button opens; `none` removes the button (CON-451) |
| `usage-page claude URL\|none` | Claude's own usage page an account's button opens; `none` removes the button (CON-464) |
| `plugins` / `plugins set JSON` / `plugins tools JSON` | The plugins Settings suggest and their installers (CON-102); a project's toggles (CON-103) |
| `shell on` / `off` | The 🐚 Shell tab (a real shell, not limited to the project folders). On by default; also ⚙︎ Settings › App |
| `auth local` / `proxy` / `dalan` | Who gets in (section 4) |
| `url https://HOST` | The public address. Only here, never from the page |
| `name [TEXT]` | The installed app's name (default "Console") |
| `port N` | The loopback port (default 8792) |
| `gateway [on\|off]` | The AI Gateway for programs on this computer: show it or switch it ([AI-GATEWAY.md](AI-GATEWAY.md)). Off after an install |
| `gateway port N` | Set its port (default 8793) |
| `gateway KEY VALUE` | One of its limits (`gateway_*`) |
| `audit [N]` | The last N audit lines (default 50) |
| `sessions SID... [--json]` | How the Sessions page shows these sessions |
| `sessions archive SID on\|off` | Archive or unarchive a session |
| `wipe` | Delete the console's whole folder (settings, accounts, key, log) |
| `uninstall` | Remove what the console made on this computer; it shows it and asks first (CON-06, below) |

**Uninstall** (CON-06). Stop the console first (Ctrl+C in the window of `console start`); behind Dalan, remove its console site
there first, or `dalan` starts the console again. Then `console uninstall` lists the folders and asks; only the whole word `yes`
removes them, and there is no way back:

- one question for the console folder with its key and accounts, the uploads and `console-versions`;
- one question each for the files of the general chats, the folders of the AI Gateway's chats, and the files you sent and got.

Your projects, `~/.claude` (with the transcripts of all chats), `~/.codex` and the program file you ran stay. In a folder that a
`DALAN_CONSOLE_*` variable names, only what the console made goes; it cannot tell that for `DALAN_CONSOLE_CHATS` and
`DALAN_CONSOLE_UPLOADS`, so it leaves these two and says so. A folder that holds one of your projects stays too.

## 3. Settings

Set from the command line (above) or ⚙︎ Settings on the page. The page can change projects and the default account,
the shell, never the public URL. ⚙︎ Settings is one list (CON-78, CON-158): **General** (Projects,
Project details, Terminal access, sessions outside the allowed folders, names under the bottom tab icons, Context & continuity), **AI accounts** (the
default is picked there; Codex accounts too), **Models**, **Token history**, **Memory**, **Plugins**, **Devices** (Add a
device: a phone's QR or a computer's six-digit code inside the console, CON-167; `dalan passkey link` here), **Appearance** (Light, Dark or System,
CON-79; accent, a custom color by picker or hex, Reduce motion on this device, CON-187), **Language** (interface language, dictation language, a mixed-language preview; CON-166), **Console** (version, restart, Updates with Automatic update, Activity log, Source with the build's revision; CON-187), **Changes** (what changed in each version, newest first; CON-487, CON-488), then **Sign out** (CON-80).
On a computer the menu and one page sit side by side. A project's gear in the Projects tab opens that project's own
block. A row with › opens its page at `#settings/<page>`. Language, theme and
the two view switches are kept on this device; the top bar has no language or theme button (CON-47). Sign out ends the
console cookie, clears what the page keeps on this device and goes to Dalan's `/.dalan/logout`, so the next visit needs
the passkey; accounts and sessions stay on the PC.
Defaults:

| Setting | Default | Meaning |
|---|---|---|
| `enabled` | false | Off until `enable` |
| `bind`, `port` | 127.0.0.1, 8792 | Loopback only; 8792 so it runs beside an older console on 8790 or 8791 |
| `public_url` | "" | The Dalan address; `auth dalan` needs it |
| `auth.provider` | proxy | `proxy` or `dalan` |
| `cookie_ttl` | 43200 s | Life of the console's own cookie; behind Dalan the page renews it by itself while the passkey login lasts (CON-476) |
| `default_account` | PC | The Claude account new sessions use; open sessions keep their own (CON-32) |
| `default_codex_account` | PC | The Codex account new Codex chats use; open chats keep their own (CON-64) |
| `shell_enabled` | true | The 🐚 Shell |
| `shell_reauth` | 600 s | A new shell needs a passkey login newer than this |
| `shell_idle` | 900 s | When no page has watched any shell this long, all shells are closed |
| `folder_list_max` | 500 | The most folders one level of the folder picker shows (CON-490) |
| `upload_mb` | 20 | Largest upload |
| `upload_max_files`, `upload_deny_ext` | 10, exe dll msi scr com apk dmg sys vbs | Files in one message; extensions that are never taken (CON-384) |
| `attach_mb`, `attach_max`, `attach_dirs` | 50, 10, [] | The biggest file an agent may attach, files in one answer, more folders it may attach from (CON-382, CON-383) |
| `attach_retries` | 2 | How often a thread may fix a refused file before its task fails, 0 to 10 (CON-430) |
| `files_keep_days`, `files_total_mb` | 0 (forever), 5000 | How long the file store keeps a file; its cap including editable copies, the oldest go first (CON-381) |
| `upload_chunk_kb`, `upload_backoff`, `upload_backoff_max`, `upload_wait`, `upload_keep` | 256, 1 s, 30 s, 90 s, 600 s | An upload goes in pieces; after a connection problem it goes on from the console's offset, without an end, after the backoff (doubled up to the max) and with smaller pieces; a piece may go this long with no byte moving; an unfinished upload stays in memory this long (CON-304) |
| `upload_tries` | 5 | Only for a file pasted in the Terminal tab, which has no tile to wait in: failures in a row before its error (CON-304) |
| `upload_read_timeout` | 30 s | The console waits this long for the next bytes of an upload; then the piece is dropped and the page goes on from the console's offset (CON-306) |
| `account_order` | `{claude: [], codex: [], local: []}` | The owner's order of each engine's accounts in AI accounts and every account menu; new accounts come last (CON-303); `local`: the local models (`ollama:` ids), always after the online accounts (CON-310) |
| `image_mb` | 5 | A photo (PNG, JPEG, GIF, WebP) up to this is never saved: it stays in memory for an hour and goes to Claude inside the message (CON-54) |
| `deny_rules` | `~/.ssh`, `~/.gnupg`, Claude's credentials and settings | Added to every Claude, with the console folder |
| `free_models` | `*instant*` | Models that never wait for a usage limit: exact names, or patterns where `*` matches any text (CON-351) |
| `claude_models`, `codex_models` | none; Codex: gpt-5.6-sol, -astra, -luna until its first good read | Custom models, added in ⚙︎ Models (CON-74) |
| `models_refresh_hours` | 24 | An account's model list is read again after this, 0 to 720; 0 = only by the button (CON-552) |
| `models_refresh_retry` | 3600 s | A list that could not be read is tried again after this, 1 to 86400 (CON-552) |
| `models_refresh_check` | 60 s | Between two looks at which lists are due, 1 to 3600 (CON-552) |
| `models_refresh_timeout` | 30 s | The time one account's program has to give its list, 3 to 300 (CON-554) |
| `models_refresh_fresh` | 600 s | Codex's list counts when its server confirmed it in this time, 300 to 86400 (CON-554) |
| `models_refresh_pages` | 20 | The most pages of Codex's list, 1 to 200 (CON-554) |
| `models_missing_reads` | 2 | Good answers in a row without a Claude model before it goes, 1 to 30 (CON-554) |
| `models_off` | none | Models the pickers hide, per engine (CON-74) |
| `engines_off` | none | Engines the pickers hide: `claude`, `codex`, `ollama` (CON-74) |
| `claude` | claude | Claude Code's file. Not on PATH (a systemd or desktop start has a short PATH): the console looks in `~/.local/bin`, `~/.claude/local` and the folders below, and puts that folder first on Claude's PATH (CON-198) |
| `codex` | codex | Codex's file. Not on PATH: the console looks in the usual install folders (npm, nvm, Homebrew, …) and saves the path it finds (CON-81) |
| `claude_installer`, `codex_installer` | `https://claude.ai/install.sh`, `https://chatgpt.com/codex/install.sh` | The official installer Install runs (CON-282); only with `installer`, never from the page |
| `codex_sandbox` | workspace-write | Codex's sandbox. With `workspace-write` a Codex thread also gets git and the network (CON-422, below) |
| `ollama` | "" | A local Ollama address for local models |
| `pr_watch`, `pr_watch_interval` | true, 60 s | Watch the pull requests a session prints, how often (CON-92) |
| `pr_watch_hours`, `pr_watch_keep`, `pr_watch_max` | 24, 600 s, 5 | Watched at most this long; a merged badge stays; per session |
| `gh` | gh | GitHub's CLI; not on PATH: the usual install folders |
| `switch_wait` | 5 s | How long the page waits for the console to confirm an account switch before it sends it again once (CON-95) |
| `send_wait` | 2 s | How long to wait for an acknowledgement before reconnecting (CON-113) |
| `send_retry_max` | 5 s | Maximum delay between automatic reconnects and send retries (CON-61) |
| `speech_wait` | 10 s | How long dictation waits for a sign of life of the microphone or its files (CON-548, CON-556) |
| `sends_kept` | 500 | How many of the last message ids the console keeps, so a message that is sent again is taken once (CON-113) |
| `time_gap` | 10 min | Not used by the chat page since CON-186 (the day line shows only where a day starts) |
| `history_messages` | 20 | Messages of you and the assistant in one page of a chat; older pages load when you scroll up (CON-600) |
| `history_items` | 200 | The most messages, tool steps, results and notices in one page (CON-600) |
| `history_read_mb` | 16 | The most megabytes of a transcript the console reads for one page (CON-602) |
| `compact_auto`, `compact_min_tokens` | true, 40000 | The console compacts big idle chats while the cache is warm (CON-100) |
| `compact_idle`, `compact_cache` | 1500 s, 3600 s | Idle time before a compact; how long the prompt cache lives |
| `compact_before_switch` | true | Compact on the old account before a manual switch |
| `switch_carry`, `carry_max_chars` | auto, 120000 | A switch carries the chat as plain text: auto (full account), resume, text; its most characters (CON-101) |
| `plugins`, `project_tools`, `install_timeout` | 3 plugins, 11 tools, 600 s | The plugins and a project's toggles with their own commands (CON-102, CON-103, CON-116) |
| `reindex`, `reindex_delay`, `reindex_off` | true, 30 s, none | codebase-memory indexes a project after a turn that changed files; projects turned off (CON-115) |
| `reindex_auto_off` | none | projects whose index is built only from the Reindex button (CON-269) |
| `threads` | true | The main session hands each real task to a thread (CON-122) |
| `thread_idle` | 900 s | Warn once after this many seconds without worker output. Checked every `resume_tick`. Set to 0 to disable (CON-335) |
| `thread_wait_max` | 3600 s | How long a thread may wait for work outside before its main session is told once and its paths are free; 1 to 604800 (CON-479) |
| `thread_wait_check` | 600 s | How often a thread that waits for something the console cannot see is woken for one look, until `thread_wait_max`; 0 disables it, at most 604800 (CON-485) |
| `tasks_max`, `task_title_max`, `task_text_max`, `task_files_max` | 500, 120, 100000, 30 | The most tasks (archived ones too), characters of a title and of a task's text, files of a task (CON-577, CON-579) |
| `task_result_max`, `task_runs_max`, `task_search_max` | 20000, 10, 2000 | Characters kept of a result, runs kept of a task, characters of a task's text that the search reads (CON-590, CON-592) |
| `task_rewrite_timeout`, `task_rewrite_file_kb`, `task_rewrite_model` | 180 s, 200, "" | Rewrite with AI: its time limit, the largest text file it reads, its model ("": the router picks) (CON-580) |
| `tasks_refresh` | 3 s | How often the page reads the tasks again while they show (CON-592) |
| `thread_max` | 3 | Threads that may work at once in all projects, 1 to 20; a queued task waits for a place (CON-143, CON-563) |
| `network_probe`, `network_interval`, `network_timeout` | HTTPS generate_204 at www.gstatic.com, 10 s, 5 s | Small HEAD through the proxy (must be 2xx), interval and timeout |
| `network_probe_ai` | claude=https://api.anthropic.com/v1/messages, codex=https://chatgpt.com/backend-api/codex/responses | At most 5 HTTPS addresses, comma separated, that must answer through the route and not refuse it (403, 451) for Connected. `claude=` or `codex=` names the program; without a name an address counts for both. Empty turns this off (CON-437) |
| `network_failures`, `network_retry` | 3, 2,5,10,30,60 s | Misses before the route is lost; the waits before each new try, the last one repeats (CON-359) |
| `network_download_mb`, `network_install_timeout`, `network_confirm` | 128, 120 s, 120 s | Download limit, installation timeout and SSH approval lifetime |
| `network_stall_timeout` | 30 s | A sing-box or Xray download that brings no data for this long ends with its reason (CON-426) |
| `network_reality_host`, `network_reality_port` | www.microsoft.com, 443 | Reality handshake host and listener port |
| `network_profiles`, `network_direct` | 0, dalanet.ir,dalans.ir | Optional connection limit (0 is unlimited); hosts (and subdomains) that never use the route |
| `network_extra_kb`, `network_extra_decodes` | 16, 2 | The largest `extra` of an XHTTP link in KB (1 to 256); the URL decodes after the first (0 to 5) (CON-432) |
| `audit_page_lines`, `audit_refresh`, `audit_window` | 60, 2 s, 300 | Activity log page size (1–100), refresh interval (1–60 s), and rows kept in the browser (200–2000) |
| `network_log_kb`, `network_log_files`, `network_log_lines` | 512, 3, 200 | The network log's size before it turns over, the files kept, the lines the page shows (CON-363) |
| `network_ping_timeout`, `network_ping_parallel` | 3 s, 4 | One ping's time limit; pings at a time (CON-369) |
| `network_ping_good`, `network_ping_slow` | 300, 800 ms | A ping under good is good, under slow fair, else slow (CON-369) |
| `network_stop_timeout` | 15 s | The wait for the old sing-box or Xray to end before a new one starts (CON-370) |
| `usage_timeout` | 10 s | One Claude usage read at most, the PC login's refresh included (CON-320) |
| `codex_usage_timeout`, `codex_usage_ttl` | 15 s, 60 s | One Codex quota read (`codex app-server`) at most, and how long its answer is kept (CON-299, CON-300) |
| `sign_in_ttl` | 60 s | How long the answer to "is this computer itself signed in to Claude or Codex" is kept, 1 to 3600 (CON-452) |
| `plan_warn_days` | 7 | Days before a plan's end from which its account card warns, 0 to 60; 0 turns the warning off (CON-449) |
| `plan_page_claude`, `plan_page_codex` | `https://claude.ai/settings/billing`, `https://chatgpt.com/#settings/Billing` | The provider's plan page an account's button opens (https, no user name or password; empty: no button); only with `plan-page`, never from the page (CON-451) |
| `usage_page_claude` | `https://claude.ai/settings/usage` | Claude's usage page an account's button opens; the rules of `plan_page_claude`, only with `usage-page` (CON-464) |
| `codex_reset_notice` | 24 h | Hours before a free Codex reset expires from which the console shows a notice, 0 to 720; 0 turns it off (CON-462) |
| `codex_reset_check` | 900 s | At most one quota read in this time for that notice, 60 to 86400; also how long "can this Codex use a reset" is kept (CON-462, CON-463) |
| `resume_tick`, `resume_delay`, `resume_backoff`, `resume_tries` | 60 s, 60 s, 60 s, 5 | The resume scheduler's look, the wait after a window resets, the first wait after a try that did not work, the tries before it waits for the owner (CON-226, CON-228) |
| `thread_engine`, `thread_mode` | claude, acceptEdits | Preferred engine and thread permissions |
| `route_auto`, `route_missing` | true, standard | Automatic selection and fallback tier |
| `model_tiers`, `model_caps` | family patterns, {} | Tier and verified capabilities by model |
| `route_rules`, `project_route_rules` | category preferences, {} | Ordered global and project rules |
| `quota_fresh`, `quota_unknown_slots` | 600, 2 | Reading lifetime in seconds and unknown quota slots |
| `quota_low`, `quota_high`, `quota_hysteresis` | 20, 50, 5 | Thread bands and recovery margin |
| `gateway_quota_min` | 2 | Minimum remaining percentage for AI Gateway, whole numbers from 1 to 99. Also 2 on upgrade |
| `slots_many`, `slots_two`, `slots_one_high` | 4, 2, 2 | Dynamic limits below thread_max |
| `queue_aging`, `route_cooldown` | 1800, 60 | Seconds per priority increase and after escalation |
| `route_nudges`, `route_escalate_max` | 2, 2 | Reminders and escalations per task |
| `route_min_samples`, `route_history` | 5, 500 | Minimum observations and retained outcomes |
| `route_fix_tries`, `route_start_tries` | 2, 3 | Refused hands before a bad soft field is dropped; failed starts before a task fails |
| `route_catalog_cache` | 60 s | How long the list of local models is kept for routing |
| `main_limit_switch` | 95 | The used percent of an account at which the main session moves to one with room (CON-420); 0: never by itself |
| `thread_limit_warn` | 90 | Percent of a window at which the main session hears of a working thread's account; 0 turns it off (CON-378) |
| `main_engine`, `main_mode`, `main_model_claude`, `main_model_cloud` | claude, auto, default, default | The engine and permissions of a new main session; `main_model_claude` only a local default model (CON-142) |
| `memory_chars` | 8000 | The most characters the memory holds, all rules together (`memory max N`) |

## 4. Who gets in

The console listens on loopback only, so the only way in from outside is a program on the same computer: Dalan's `dalan`, or a gateway of your own.

- **`auth dalan`** (for Dalan users): the site is locked with `dalan passkey on <site>` ("Only me, with my
  passkey"). Dalan checks the passkey before any request reaches the computer. The console then checks four things on
  every request: it comes from the local agent (CON-85: `X-Tunnel-Proof`, a secret the agent makes at each start of the
  console, keeps only in memory and sends to exactly 127.0.0.1, AGT-37), it was forwarded for `public_url`'s host, it carries
  `X-Dalan-Auth-Time`, which Dalan sets only on a passkey visit (CON-467, SITE-37), and `public_url` still sends a visitor
  to the passkey page (it asks Dalan, cached briefly). If someone turns the passkey off, the very next request gets 401.
  A bad program of your own OS user can still read your files; no local lock stops that fully.
- **`auth proxy`** (for another gateway): the gateway sends the secret of `console init` in `X-Console-Auth`
  and the user in `X-Console-User`, optionally the passkey time in `X-Console-Auth-Time`.

- **`auth local`** (CON-471, the start value): only a browser on this computer. `console open`
  prints a link that works once, for `open_ttl` seconds (60), and opens it; then the cookie. Any `X-Forwarded-*`,
  `Forwarded`, `Via` or `X-Dalan-*` header, any `Host` but `localhost` and `127.0.0.1`, and a request of another page get 401, so
  a tunnel to the port opens nothing. Another user of this computer could read the link from the browser's command line at
  that moment; it still works only once.

One way in is on at a time: `prepare` (Dalan's setup) sets `dalan`, and `local` is off.

After that check the page gets a signed cookie `ac_session` (HttpOnly, SameSite=Strict, Secure on https) and every
POST needs its CSRF token in `X-CSRF` and a same-origin `Origin`. Refused requests are audited (a burst as one line). A page load keeps the cookie's nonce, so open pages (another tab, the thread pane) keep their token; a refused request is read first, so the relay never shows HTTP 502 (CON-199).

A passkey login lasts 24 hours from the passkey check (`Sites:PasskeyLoginHours`, Dalan's admin setting). When it ends, the open
page goes to the passkey page by itself and comes back to the same view, with the typed text, the files and a message that was
on its way (CON-474, CON-475); Sign out removes them, in every open tab. No connection, a stopped computer or an error never sends it there. When the page only has to
renew its own cookie, nothing is loaded again (CON-476). `stillSignedIn()` in `net.js` is the one way for every call.

`auth dalan` works the same on Linux, macOS and Windows, and only when the agent runs the console itself (`dalan console
setup`). A console run by hand (`console serve`) refuses every request there; use `setup`, or `auth proxy` with a
gateway of your own.

## 5. Security

- **AI Gateway**: off by default. It has a port of its own on 127.0.0.1 and no route of the console. It is the only door without a
  lock (CON-544): while it is on, every program and every user on this computer can use the accounts, and the projects when you
  allow project chats. A web page and a tunnel are refused. Prompts and answers are never logged ([AI-GATEWAY.md](AI-GATEWAY.md)).
- **Data**: one folder, `~/.config/dalan/console/` (macOS `~/Library/Application Support/dalan/console`, Windows
  `%APPDATA%\dalan\console`), mode 0700, files 0600. Settings, accounts and their tokens are in one sealed file
  (AES-GCM, key in a separate 0600 `key` file of this computer; on Windows that key is sealed with DPAPI for this
  Windows user). A copied store opens nowhere else.
  One exception: a named Codex account's sign-in (`codex/NAME/auth.json`) stays as Codex writes it (0600 in a 0700
  folder), because Codex refreshes it itself (CON-62). The console folder is in every Claude's deny rules.
- **Audit**: every login, setting change, account change, session action and shell start is a sealed line in
  `audit.sealed`; `console audit` reads it.
- **Token isolation**: each Claude gets its account's token only in its own environment and its own 0600
  `--settings` file, deleted when it ends. The console never writes `~/.claude/settings.json`.
- **Folders**: Claude works only in the project's folders; file tool requests outside them are refused, and
  permission requests come to the page (✅/❌), except on Full access, which allows them at once and shows no card;
  a chat the console opens itself runs on the default permissions of Settings (CON-251). Claude's multiple-choice questions (`AskUserQuestion`) open a question
  form instead: Send gives Claude the chosen answers, Cancel tells it there is no answer (CON-132). Codex asks nothing
  during a turn (`codex exec`).
- **Shell**: on by default, ⚙︎ Settings or `console shell off` turns it off, never as root or Administrator, needs a fresh passkey login,
  closes when idle.
- **Frames**: only the console's own page may frame it (`frame-ancestors 'self'`, for the thread's pane); another
  site never can.
- **No foreign host**: the page, fonts and terminal library are embedded in the program.
- **New devices**: only from a device with the passkey (Settings > Add a device) or on the computer with sudo
  (`dalan passkey link`); the console's lock keeps the name on this computer (SITE-60 to SITE-62, AGT-35, AGT-36).
- **Turn off fast**: `console disable`, or `dalan passkey reset <site>` (everyone logged out), or stop the agent.

## 6. Architecture

```
phone ──https──> Dalan (passkey gate) ──tunnel──> dalan agent ──http──> 127.0.0.1:8792 console ──> claude / codex / shell
```

- **Launcher** (CON-472): `console start` runs the version that `current` names in `<local app data>/dalan/console-versions` and
  holds its stdin, so no console is left when the launcher goes.
- **Names**: the data folders, the `DALAN_CONSOLE_*` variables and the browser's keys carry the name Dalan from the time the
  console was a part of `dalan`. They stay, so nobody loses data.
- A small HTTP/1.1 server of its own (`Http.cs`). The page reads by SSE and writes by POST, because the tunnel
  carries no WebSocket.
- Claude runs as `claude -p --input-format stream-json --output-format stream-json`; the console passes the
  stream to the page and answers permission requests (and `AskUserQuestion` with the owner's answers, CON-132). Codex runs as `codex exec --json`.
- Sessions are Claude's own transcripts (`~/.claude/projects`), so a session started on the computer can be
  resumed on the phone and back. A lock keeps one session driven from one place.
- The terminal is a real pty: `posix_openpt` + `posix_spawn` on Linux and macOS, ConPTY on Windows (CON-84). The
  Shell tab starts the login shell (`bash`, macOS `zsh`), on Windows PowerShell (`pwsh` when installed); `shell`
  changes it. On Windows, `claude` and `codex` are found with PATHEXT, and an npm `.cmd` runs its real program.

### Endpoints

All need the gate of section 4; POSTs also need the cookie and `X-CSRF`.

| Method and path | What |
|---|---|
| GET `/`, `/reauth` | The page (sets the cookie); `/reauth` refreshes the login for the shell |
| GET `/static/*`, `/manifest.webmanifest`, `/sw.js` | Embedded files |
| GET `/static/files.json` | The build and its files, each with its size and SHA-256, for the service worker (CON-629) |
| GET `/api/state` | Settings, accounts, projects, shell on or off; `signed_in` for `claude` and `codex`: this computer's own sign-in, `null` when not known (CON-452); `signed_out` on an account whose sign-in the engine refused (CON-562) |
| GET `/api/build` | The build id (the page reloads on a new build) |
| GET `/api/folders` | `?path=` (empty = the home folder): the subfolders' names, each with `git`, and `why` when it cannot be listed (CON-490) |
| GET `/api/sessions` | Recent sessions |
| GET `/api/threads` | `?sid=`: the main session of a session (itself, or its thread's) and its threads: id, title, task, session, state, last reply, priority, tasks (state, priority, what it waits for), why each one waits (`route`: `wait`, `by`, `accounts`, `refused`, `reset`), `capacity` (`max`, `limit`, `room`, `why`, `running`, `resting`, `queued`, `requests`, `reset`) and `thread_max` (CON-124, CON-147, CON-564, CON-565) |
| GET `/api/tasks`, `/api/task?id=` | The owner's tasks: the list (title, project, status, the state of its run, `can_run` with why not), and one task with its text, files, runs and whether Undo is available (`can_undo`) (CON-574 to CON-598) |
| POST `/api/tasks/add`, `/edit`, `/undo` | `{new, title, text, files, project?, status?}` makes a task, one for one `new`; `{task, rev, …}` changes what it names (`status` can be `todo`, `doing`, `done` or `cancelled`). `undo` brings the earlier text back. An older `rev` is 409 `changed`, a task at work 409 `locked` (CON-576, CON-579, CON-586, CON-596) |
| POST `/api/tasks/rewrite`, `/rewrite/cancel` | Rewrite with AI, text only (CON-580) |
| POST `/api/tasks/run`, `/withdraw` | `{task, rev, project, press, confirm: true}`: one run for one `press`; take a queued run out of the line (CON-582 to CON-584) |
| POST `/api/tasks/archive`, `/remove` | Archive or remove an unlocked task with `{task, rev}`. Older pages can still archive with just `{task}` (CON-591) |
| POST `/api/projects/main` | `{sid}`: this session becomes its project's one main session (CON-152); `/api/state` lists `project_mains`, `/api/sessions` marks `main` |
| POST `/api/threads/control` | `{sid, title, action, priority, account}`: stop, continue, cancel, close or priority of a thread, as the main session's control line, or `account` (switch its account and continue, CON-327); the main session is told (CON-145) |
| GET `/api/history` | The last page of a session's visible conversation, read from the end of its transcript (CON-600, CON-602). `older`: the cursor of the page before it, missing at the chat's start; `before=<cursor>` gives that page (CON-601; 400 for a bad cursor, 409 with `code: "changed"` when the transcript is not the same any more). For a running session also `seq` and `run`, the event it ends at (CON-77). `sent=<ids>`: `taken` says which of these message ids the console took (CON-317) |
| POST `/api/accounts/suspend`, `/api/codex-accounts/suspend` | `{name, suspended}`: a suspended account keeps its sign-in, gets no new work and its usage is not read (CON-497); a suspended default moves to another account. Answers as `/api/state` |
| GET `/api/usage` | Account limits and usage; `at` is when they were read, `stale` with `why` when only the last good read is known (CON-319); `at` moves only after a whole read (CON-495) |
| POST `/api/usage/refresh` | Every Claude and Codex account read again now, at once, each within its timeout (CON-320): `{claude, codex}` in the shapes of the two reads |
| GET `/api/codex-usage` | Each Codex account's 5-hour and weekly quota from `codex app-server` (CON-299, CON-300): `{name, five_hour, seven_day}` as `{used, resets_at}`, or a short `error` code; `stale` with `at` when only the last good read is known; `fresh=1` reads again; `resets` `{count, expires_at?, redeem}` with free resets (CON-460) |
| GET `/api/models` | The model lists of the pickers with `labels`, `claude_efforts`, `codex_efforts`, `lacks` (the models an account has not) and `refresh`: `{running, done, total, at, failed: [{engine, account, why}]}` (CON-553, CON-555) |
| POST `/api/models/refresh` | Every account's model list read again now, in the background (CON-553); the same shape, and a second call starts no second run |
| GET `/api/codex-resets` | The free resets that expire soon and whose notice is not closed (CON-462): `notices` of `{name, count, expires_at, keys}`. POST `/api/codex-resets/seen` `{keys}` closes them |
| POST `/api/codex-accounts/reset` | Uses one free reset (CON-463): `{name, press, confirm: true}`, `press` a UUID, the same for a retry; `outcome` is `reset`, `alreadyRedeemed`, `nothingToReset`, `noCredit`, `busy`, `refused` or `unknown`. Only from the page |
| GET `/api/usage/history` | Token history (CON-73): `days` 1, 7, 30 or 90, `engine` all, claude or codex, `source` all or one app (CON-131); totals by kind, per engine, per model, per app, per day, and the chart's series |
| GET `/api/health` | Claude version check (`?live=1` for a live test) |
| GET `/api/audit` | The last audit lines |
| GET `/api/audit/page` | Up to `n` entries, oldest first. Use `before` for history or `after` for new entries. A clear returns the latest page with `reset`. |
| POST `/api/audit/clear` | Signed-in owner, same origin and CSRF. Atomically replace the sealed audit log with the clear event. |
| GET `/sse/chat`, `/sse/term` | Event streams of a chat and of a terminal; `new=<name>` joins the new chat opened with that name (CON-493) |
| POST `/api/stream` | The page's messages to its open stream (send, answer a permission, interrupt) |
| POST `/api/upload` | Upload a file for Claude or Codex to read. Every file is copied into the file store and answers `{id, link, name, size}` (a photo up to `image_mb` also `{image}` for Claude's image block), never a path (CON-54, CON-381). With `id`, `offset` and `total` the body is one piece: `{offset}` until the last piece, HTTP 409 `{offset}` when the console has another offset (CON-304) |
| GET `/api/file` | A stored file: `?id=`, with `&inline=1` only for a picture or PDF (CON-385) |
| GET `/api/files` | `?sid=`: a chat's files, newest first (CON-387) |
| GET `/api/image` | A photo: `?id=` from memory (an hour), or `?sid=&ref=line.block` from an allowed session's transcript (CON-54) |
| POST `/api/settings` | Projects, the default account (`default_account` or `default_codex_account`, which also sets the default engine, CON-321), thread defaults (CON-121) |
| POST `/api/logout` | Sign out (CON-80): ends the `ac_session` cookie, audited; answers `next`, `/.dalan/logout` behind Dalan, else `./` |
| POST `/api/codex-accounts/add`, `/cancel`, `/edit`, `/remove`; GET `/api/codex-accounts/login?name=` | Codex accounts; `add` with `way: chatgpt` answers the sign-in address and code, `login` its state (CON-63) |
| POST `/api/accounts/add`, `/api/accounts/edit`, `/api/accounts/remove` | Accounts; `edit` (of either engine) takes `label`, `note`, `plan_end` (`YYYY-MM-DD` or empty) and `plan_repeat` (empty, `month`, `year`); a field not sent stays (CON-447) |
| POST `/api/projects/rename` | Rename a project with its rules, sessions and threads (CON-168) |
| GET `/api/projects/usage?project=` | A project's tokens of the last 90 days (CON-168) |
| POST `/api/sessions/archive`, `/pin`, `/remove`, `/takeover` | Archive, pin (CON-156), delete, or take a session from the computer |
| POST `/api/sessions/bulk` | `{sids, action: archive\|unarchive\|remove}` for many sessions; answers `{done, failed: [{sid, why}]}` |
| POST `/api/close` | Close a chat or a terminal |
| GET `/api/memory`, POST `/api/memory/add`, `/edit`, `/remove` | The memory (CON-33); GET also gives `pending`, the proposals of open chats |
| POST `/api/memory/answer` | Answer a proposal from the page: `{id, scope: all\|project\|"", project}` (CON-164) |
| POST `/api/plugins/custom`, `/api/plugins/custom/remove` | Add or edit one of the owner's own plugins (`id` to edit; `project` and `enable` to turn a new one on), or remove one (`id`; CON-185) |
| GET `/api/speech`, POST `/api/speech`, GET `/api/speech/file` | The files of speech to text on this device: their state, start the one download (an empty body), one file by its word `?id=plain`, `relaxed`, `vad` or `model` (CON-546) |
| GET `/api/programs`, POST `/api/programs/install` | Claude Code and Codex: found, path, version, `on_path` (a terminal finds it by name), the installer's line, its job; install one, or update it (`update`; CON-281 to CON-284) |
| GET `/api/plugins`, POST `/api/plugins/install`, `/api/projects/tool` | Plugins and project tools: installed or on, their jobs; install one, or turn a project's tool on or off (`on`; CON-102, CON-103) |
| POST `/api/projects/tool/action`, `/api/projects/tool/option` | A project tool's own button (`{project, tool, action}`, CON-268) or switch (`{project, tool, option, on}`, CON-269) |
| POST `/api/restart` | ⚙︎ Restart (CON-35): read the store again; under its launcher, the console starts again |
| POST, GET `/api/update` | ⚙︎ Check for update (CON-53): start the checked update (409 when run by hand); its step |

## 7. Troubleshooting

| Message | Fix |
|---|---|
| 503 "the web console is off" | `console enable` |
| "The console stopped with exit code …" (`dalan`'s log) | The console ended by itself; the agent starts it again after the pause it names, and the other sites stay online. If it comes back again and again, read the lines before it |
| "not from the local Dalan agent" | The console was run by hand (`console serve`): stop it and use `dalan console setup` |
| "no passkey check from Dalan" | The site is not behind the passkey: `dalan passkey on <site>` |
| "not forwarded by Dalan for public_url" | `console url` must be the exact address you open |
| "public_url … passkey" | `dalan passkey on <site>` |
| "refusing to run as root" or "as Administrator" (CON-20) | Run as your own user. On Windows, use a window that was not opened with "Run as administrator". With UAC off, or in the built-in Administrator account, every program has these rights: use another account. Behind Dalan, `dalan` itself must run without them: start it from a normal window, or sign out and in |
| "this binary knows v1: update it" | A newer console wrote the store. Nothing was changed: run the newest version |
| An account added with the CLI is not on the page | ⚙︎ Settings → Console shows the data folder; `console accounts list` prints its own. Run the CLI as the same user on the same folder, then ⚙︎ Restart |
| Claude version warning | `console health --live`; if it passes, it is fine |
| A thread waits "for room" | Every fitting account is full, low (only a task that goes on starts there) or unknown; `[[console:usage]]` shows the bands and resets. It starts by itself at the reset |
| A thread is blocked | A prerequisite failed, was cancelled or is unknown: continue it, or send `unblock` after you check its missing output |
| A hand is refused | The console message names each bad field; a pinned model that is off, an effort the model has not, or a capability no model has (`model_caps`) |
| A Codex thread cannot fetch, push or use `gh` | It needs Codex 0.179.0 or newer (⚙︎ Settings shows the version; Install updates it), `codex_sandbox` on `workspace-write`, and Linux or macOS. A chat you open on Codex yourself has no network and a read-only `.git`: hand the work to a thread. Check on the PC that `git push` and `gh auth status` work for you: the thread uses the same sign-in |
| "Bad owner or permissions on /etc/ssh/…" in a Codex thread | Plain `ssh` in Codex's sandbox refuses the system's ssh files. git is told to read only `~/.ssh/config` (`GIT_SSH_COMMAND`); set your own `core.sshCommand` to change it |
| "NOT delivered: … belongs to a different chat" | The path is a stored file of another project's chat. Copy the content into this project and attach that. "never registered" or "not the stored file": the same fix |
| "failed because the console did not accept its file" | The reason follows the name. "outside the allowed folders" is mostly a file in a worktree or temporary folder that is gone: `continue` the thread, it is told its own folder again |
| A thread runs a cheap model | The hand had no spec (`route_missing`), or its size was small: hand `complexity`/`risk`, or name `model` |
