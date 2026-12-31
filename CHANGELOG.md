# Changelog

New kits and changes, newest first.

## 2026-12-30 (new app and new picks, no new version)

- Rent or own?: a calculator that shows what your AI costs you a month. It's the first app in the kit, and it's one web page with nothing to install: [apps/rent-or-own](apps/rent-or-own/README.md). Open it at [daeliel.github.io/holdout/apps/rent-or-own](https://daeliel.github.io/holdout/apps/rent-or-own/), or download the one file and double-click it. It puts three numbers side by side - a closed model paid by the token, an open-weights model paid by the token, and a machine you own, electricity included - and tells you which is cheapest for the amount you use. If you pay for a monthly plan, you enter its price and it becomes the fourth number. It says so when the answer is "keep renting".
- It fetches today's prices from OpenRouter's public price list, with no account and no key, and for an open-weights model it lists every company that sells it and what each one charges. Offline, it works from a price list saved in the file and shows the date of that list.
- Nothing you type leaves the page. It loads nothing from anywhere else, and its security rule only lets it read the price list.
- One switch shows your month if the token prices double. The page also lists what its numbers leave out: quality, your time, how much a plan really covers, how much power your own machine draws, resale value, discounts and fees.
- The sums are checked by `npm test`.
- The repository now also works as a small website through GitHub Pages, so the calculator has an address of its own. The empty `.nojekyll` file tells GitHub to serve the files as they are, and `404.html` answers a wrong address with links to the calculator and the kit.
- PROMISES.md reviewed. Signal one (regulators) has a dated note: on December 21 the European Commission said it will review Nvidia's purchase of Hugging Face, and Nvidia can't close the deal until the Commission clears it. Signal four (identity checks) has one too: no hearing or vote on the TRACE Act has been reported, and the bill expires with this Congress on January 3 unless it passes first. Signal three (licenses) is unchanged.
- The picks log has the picks of January 2. Sage-A1.5-27B (Shanghai AI Laboratory) is the new main pick, tested in the Gauntlet on December 28 and again on December 30, and Gemma 4 12B stays the small-machine pick. `get the latest picks` fetches those two from now on.
- The January 2 picks are in the log a few days early. The piece that explains them goes out on January 2, and its link in the log works from that day.
- Also tested this week and not in the log: Nemotron-Labs Cascade-3 (Nvidia), whose pages look finished while one of its four apps and three of its four games don't work, and LLM-jp-4.2 8B (National Institute of Informatics), a small model that did worse than Gemma 4 12B. The piece has the details.
- The skills didn't change, so the version number stays 0.10.0.

## 2026-12-23 (notes only, no new version)

- The README now describes pi-client as it is today: a toolkit that lets a small local model carry a whole build on its own, from a blueprint to a tested result, with the guardrails as one part of it. Nothing in the kit itself changed.

## 2026-12-22 (picks only, no new version)

- The picks log now has the picks of the last two issues. December 19: Muse Glimmer 30B (Meta) and Gemma 4 12B (Google), from [The AI leaderboards are gamed](https://read.juricadujmovic.com/p/ai-leaderboards-gamed-test-your-own-model). December 26: Muse Glimmer 1.5 (Meta) is the new main pick, tested in the Gauntlet on December 22, and Gemma 4 12B stays the small-machine pick. `get the latest picks` fetches those two.
- The December 26 picks are in the log a few days early. The piece that explains them goes out on December 26, and its link in the log works from that day.
- Also tested this week and not in the log: Mistral 5 Nano. Its apps work and so do three of its four games, but on a single 24 GB graphics card each game took up to half an hour to write and its pong ran out of room on both tries, so it isn't a pick for that kind of machine. Its file also comes in two parts, which the log has no place for yet. The piece has the details.

## 2026-12-21 (notes only, no new version)

- PROMISES.md reviewed. None of the four Hugging Face signals changed status. Signal three (licenses) has a dated note: the public tracker still counts 37 changes, 9 of them more restrictive, but it has no December entries yet, while reports say several Chinese labs now publish weights later and under stricter terms. Signal four (identity checks) has a dated note too: the TRACE Act is now H.R. 11301, with no hearing or vote so far.
- The second piece is out: [The AI leaderboards are gamed](https://read.juricadujmovic.com/p/ai-leaderboards-gamed-test-your-own-model). The Gauntlet's row in the README now links straight to it.

## 0.10.0 (2026-12-15)

- The Gauntlet: eight trials to test your own model. A new skill that puts any model you run in LM Studio or Ollama through the same eight trials every time - following instructions, reasoning, reading a document, writing code, using tools, describing a picture, building an app and building a game - and gives you a scorecard. Say `run the gauntlet on <model name>` or `test my model`.
- Five trials are scored by code. The other three (the picture prompt, the app and the game) wait for your eyes: you look at what the model made, tick a short checklist, and only then do they get a score. A trial nobody has judged never counts.
- The questions are made fresh from a number called the seed, so there's no answer list for a model to have memorized, and two people on the same seed get the same questions.
- Nothing leaves your machine. The kit talks to your own model server and nothing else, and the result files hold no user name, folder path or machine name.
- One trial runs small pieces of code the model wrote. It asks you first, every run, and runs them in a box with no access to your files. That lowers the risk - it isn't a guarantee. The details are in [SAFETY.md](skills/models/gauntlet/docs/SAFETY.md).
- Speed is shown next to the scores and is never part of one. A quick run takes about 15 to 20 minutes on a 9B model that thinks a lot; `--full` runs every question and can take over an hour.
- Tested on Windows with LM Studio and Ollama. Mac and Linux are untested so far - if you try it there, [tell me how it went](https://github.com/Daeliel/holdout/issues/new?template=skill-problem.md).
- The holdout skill itself is unchanged; its version number moves to 0.10.0 with the release.

## 0.9.2 (2026-12-14)

- The holdout skill no longer offers helper files as if they were models. Some repos ship a small "drafter" next to the model (a file that only speeds up the main model and can't run on its own, often named dflash or mtp), and a vision add-on (mmproj). These are now always left out of the file list, so you can't end up downloading one instead of the model.
- The skill's own version number now matches the release (it still said 0.9.0).

## 0.9.1 (2026-12-12)

- The first piece is out: [Nvidia is buying Hugging Face](https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai). PICKS.md, PROMISES.md and the README now link straight to it.
- PROMISES.md: signal four (identity checks for downloads) now shows a warning, after the TRACE Act was introduced in Congress on December 9.
- Dropped the old `the-keep` name everywhere: settings live only in `~/.holdout`, and the installer only looks for the current holdout skill in Pi installs from github.com/Daeliel/holdout.

## 0.9.0 (2026-12-10)

- The skill is now called holdout. Say `get <model>`, `get the latest picks` or `add <model> to my holdout`. The old `keep` wording still works.
- The script is now `holdout.mjs` in `skills/models/holdout`. The installer still finds installs that use the old `keep` folder.
- New Ollama models are named `holdout/<model>`, and Pi's provider is `holdout-lmstudio` or `holdout-ollama`. Uninstall removes both the new and the old names.
- New 90s-style banner and `holdout.nfo`; new slogan: Run it. Keep it. Own it.
- PROMISES.md now tracks the weekly piece and the weekly From the Vault note.
- LM Studio: `register` now links from whichever kept copy shares a drive with LM Studio's models folder (the second copy, too), finds a custom LM Studio models folder, prefers a copy on an SSD and warns when the linked copy is on a hard drive.
- The December pick and the large starter model are now OpenUncensored's Qwen4-35B-A3B build (Apache 2.0), replacing DealignAI's build, which carries its own custom license.
- Picks now name every shared-memory machine a model fits on: a Mac, Nvidia's DGX Spark or an AMD Ryzen AI Max PC.
- PROMISES.md watches a fourth signal: whether a new AI law ties renting compute or downloading models to a verified identity.
- README: the Holdout name and rampart logo belong to Jurica Dujmović and aren't covered by the MIT license.

## 0.8.0 (2026-12-09)

- The Keep is now The Holdout. The repository lives at https://github.com/Daeliel/holdout, and the old address forwards there.
- The `keep` command and skill stay the same: anything you take from The Holdout, you keep.
- Settings now live in `~/.holdout`. If you installed before the rename, your `~/.the-keep` folder keeps working as it is.
- Pi installs from the old address keep working, and the installer recognizes both.

## 0.7.2 (2026-12-09)

- Typing small or floor at the faster-or-smarter question now picks that model, instead of being read as smarter or faster.
- Saying no to winget on a PC without Node.js stops with a clear next step, instead of a chain of errors. Without Git, The Keep skills and pi-client are skipped with a note.
- Uninstall cleans Pi's models.json even when settings.json can't be read, and the other way round.
- The installer records the NuGet package source it adds for the winget setup, and uninstall explains why it stays.
- Time-left estimates are rounded (about 5, 10, 20, 30 min) and hidden until a big download is 10% done, so they no longer jump around.

## 0.7.1 (2026-12-09)

- A dry run no longer changes your settings file. Older settings are converted in memory and saved only on your next real change.
- The installer sets up winget only after you say yes to the plan, explains each step in a dry run, and carries on without app installs if you say no.
- Faster is now the default choice when the faster model runs fully on your graphics card. Typos in the model and speed questions are asked again instead of guessed.
- Uninstall only touches Pi's settings when The Keep's entries are in them, never restores The Keep's own default, and can remove the winget setup module it added.
- Download progress prints every 5% or once a minute instead of every 20 seconds.
- Clearer endings when no engine was chosen; the guide updates only The Keep.
- Unknown commands answer in plain JSON; fewer crashes on Windows when a command stops early.

## 0.7.0 (2026-12-09)

- **keep**: `starter` estimates how fast each model will run on your machine, in tokens per second, from your graphics card's memory speed and how much of the model fits on it. When the biggest model that fits would spill into system memory and a smaller one runs fully on the card, it offers both: smarter or faster, your choice.
- **installer**: sets up winget itself when it is missing, the way Microsoft documents it (switch on the built-in copy, then Microsoft's repair tool, then the Microsoft Store). Shows the speed of every model and asks smarter or faster when both are good choices.
- **picks/PICKS.md**: starters list total and active parameters, used for the speed estimate.

## 0.6.1 (2026-12-09)

- **installer**: fixes from a full test run: uses the keep script shipped with it, refreshes PATH before checking, prefers a local drive for the archive and keeps saved settings in step, offers "none" when you have both engines, keeps the Ollama model name for Pi, reads and writes Pi's settings as UTF-8, finds LM Studio's command-line tool in either place, updates only The Keep. Uninstall now removes only The Keep's entries from Pi's settings instead of restoring old copies. winget is required only when something needs installing. Clearer wording throughout.
- **keep**: memory saved by older versions or typed by hand (64, 24) is read correctly. Says plainly when the picks log has no starters list.

## 0.6.0 (2026-12-09)

- **install-windows.bat**: a Windows installer that checks what you have, asks before every change, and sets up LM Studio or Ollama, the Pi agent, The Keep, pi-client and a first model sized for your computer, then tests it all. `-DryRun` shows every step without changing anything; `-Uninstall` removes only what it added.
- **picks/PICKS.md**: a `starters` list of first models, one per machine size: Qwen4-35B-A3B (large), Qwen3.6-35B-A3B (mid), Qwen3.5-9B (small) and Qwen3.5-4B (floor), all uncensored builds.
- **keep**: new `starter` command picks the right one for your machine with a fixed rule. Models added to Ollama get a 32K context, enough for an agent like Pi. Machines under 20 GB of RAM keep a smaller reserve, so 8 GB laptops can run the floor model.

## 0.5.2 (2026-12-09)

- **keep**: `--engine lmstudio` (also `lm-studio`, `lms`, or `lm studio` with or without quotes) is understood.

## 0.5.1 (2026-12-09)

- **keep**: `register`, `copy` and `record` now always name the model they act on, so they can never pick up the wrong one. `register` takes `--engine` to add a model to an engine other than your saved one ("add my qwen3 4b to Ollama"), and says so when the model is already there. New `help` command. Checksums of several files kept from the same repo are merged instead of replaced.

## 0.5.0 (2026-12-09)

- **keep**: kept models now show up in your engine. Ollama gets the model under `keep/<name>:<quant>` (Ollama keeps its own copy, and the skill checks there is room first). LM Studio links to the archived file, so there is no second copy. llama.cpp and MLX run it straight from the archive.
- **keep**: Mac users with MLX get ready-made MLX builds, 4-bit first, instead of full-precision files. This is new and not yet tested on a real Mac: reports welcome.

## 0.4.1 (2026-12-09)

- **keep**: always reads the newest picks, even in the first minutes after they are published.

## 0.4.0 (2026-12-09)

- **keep**: a helper script now does every deterministic step: hardware detection, settings, reading the picks, matching names, ranking search results, choosing the file that fits, background downloads that resume after a dropped connection, SHA-256 checks against Hugging Face and the newsletter's published checksum, the second copy and the manifest. The model only talks to you. Needs Node.js 18 or newer (every Pi install has it); without it, the skill follows plain step-by-step instructions instead.
- **tests**: 55 automated tests run the script against a fake Hugging Face.

## 0.3.0 (2026-12-09)

- **keep**: download progress now comes from a small script shipped with the skill, so speed and time left are always right, even on small models.

## 0.2.0 (2026-12)

- **keep** (skill): type `keep <model>` and the model is yours for good, saved to your own drive with its license as of that day, a pinned version, checksums, a backup copy and the engine that runs it. Short or informal model names work, and so do other words: save, download, get, grab, back up, archive. It picks the file that fits your machine, shows download progress, and asks for your folders only once.
- **picks/PICKS.md**: the newsletter's model picks in one dated log, each pinned to the exact version and checksum I tested. Type `keep the latest picks` and the skill reads it, starts on the ones that fit your machine, and checks every file against the published checksum.
- **keep**: tells you when a newer version of The Keep is out. Update with `pi update --extensions`.
