---
name: holdout
description: >-
  Get open AI models onto the user's own drive for good: the model file, its license as of that day, a
  pinned version, checksums, a backup copy and the engine that runs it. Use whenever the user wants an
  AI model saved to their own machine, in any wording: "get qwen4", "add qwen3 4b to my holdout",
  "download <model>", "get me <model>", "grab <model>", "save <model>", "keep <model>", "back up
  <model>", "archive <model>", "add <model> to my collection", or a pasted Hugging Face link. Model names
  can be short or informal. Also use for the newsletter's picks ("get the latest picks", "add the latest
  picks to my holdout", "what models do you recommend now"), for a starter set ("build my AI baseline"),
  for refreshing the holdout, and when the user worries about models, licenses or download sites
  changing or disappearing.
license: MIT
metadata:
  version: "0.9.0"
---

# Your holdout

Goal: a holdout, the user's own collection of open models they own outright, that keep working if a download site, a license or a policy changes. Each model is saved with the exact terms it came under, pinned to an exact version, checked against its published checksum, and copied to a second drive.

The everyday use is one short line: `get <model>`, or `add <model> to my holdout`. Users will phrase it many ways: get, add to my holdout, save, keep, download, grab, back up, archive, add to my collection. Treat them all as the same request, and treat informal names ("qwen 4", "the new uncensored qwen") the same way.

## Start here: is Node.js installed?

Run `node --version`.

- **v18 or higher:** use the helper script, as described below. It does all the measuring, matching, downloading and checking, so you never have to work out a number yourself.
- **Missing, or older than v18:** do not install anything. Tell the user in one line: "Node.js isn't installed, so I'll do this step by step." Then read `MANUAL.md` in this skill's folder and follow it instead of the rest of this file.

## The helper script

The script is `scripts/holdout.mjs` in this skill's folder (the folder that holds this SKILL.md). Run it as:

```
node "<skill folder>/scripts/holdout.mjs" <command> [arguments]
```

Every command prints one JSON object. **Show the user its `say` field exactly as written.** Use the other fields to decide the next step. Never change the numbers in `say`, and never calculate sizes, speeds, times or fits yourself.

| Command | What it does |
|---|---|
| `settings` | Shows saved settings, or answers `"need": "setup"` on a first run |
| `detect` | Finds RAM, graphics card and installed engines |
| `setup --archive DIR --second DIR\|none --engine NAME` | Saves first-run settings |
| `settings --set key=value` | Changes one setting, for example `second_copy=E:\AI-copy` |
| `picks` | Reads the newsletter's picks and checks them against this machine |
| `starter [--tier T]` | The best first model for this machine (large, mid, small or floor), from the starters list |
| `match "<name>"` | Says whether a name is one of the picks |
| `search "<name>"` | Finds a model on Hugging Face, best match first |
| `check <repo>` | Says whether it is already kept, or already on disk elsewhere |
| `choose <repo> [--file F]` | Picks the file that fits this machine, with license, gating and free space |
| `download <repo> --file F --revision SHA [--sha256 H]` | Starts the download in the background |
| `status` | Progress of the running download or copy, and the checksum result |
| `copy <repo>` | Copies a kept model to the second-copy folder and checks it |
| `record <repo>` | Writes DOWNLOADED.txt and the MANIFEST.md row |
| `register <repo> [--engine NAME]` | Makes a kept model show up in an engine: the saved one, or the one named with `--engine` (`ollama`, `lmstudio`, `llama.cpp`, `mlx`) |
| `help` | Lists every command and option |
| `version` | Says whether a newer version of The Holdout is out |

## Rules

- Ask once before each download, showing what `choose` said. The one exception is "get the latest picks", which is the user's yes.
- If any command answers `"ok": false`, show its `say` and do what it says. Do not work around it.
- If `status` says **STOP**, the file does not match its published checksum. Do not use it, do not retry, and show the message as it is.
- Never print, log or save access tokens. Never delete a kept model without the user's yes.
- Run nothing from the folder the user started in that would leave files there.
- Never edit the files in `~/.holdout` (or `~/.the-keep` on older installs) or the `.keep-*.json` files in the archive by hand. If you are unsure how to do something with the script, run `help`.

## First run

Run `settings`. If it answers `"need": "setup"`:

1. Run `detect` and show its `say`.
2. Ask the user three things in one message: the archive folder (the main copy), a second-copy folder on another drive or a NAS (or "none"), and which engine they run models with (suggest the ones `detect` found).
3. Run `setup` with their answers and show its `say`. It prints where the settings were saved and warns if there is no second copy.

After that, never ask again. "Change my archive folder" means `settings --set archive=<folder>`.

## Get one model: "get <model>" or "add <model> to my holdout"

1. **Find the repo.**
   - A Hugging Face link or an `owner/name` id: use it as it is.
   - Otherwise run `match "<name>"`. If it matches, use that repo and show its `say` ("That is the 9 December pick…").
   - Otherwise run `search "<name>"`. Use the first result and keep the alternatives for the confirmation. If it finds nothing, ask the user for a link.
2. **Already kept?** Run `check <repo>`. If it is kept, show `say` and stop.
3. **Choose the file.** Run `choose <repo>`, adding `--file F` only if the user named a file. If it answers `"ok": false`, `"gated": true` or `"enough_space": false`, show `say` and stop.
4. **Confirm once.** Show `choose`'s `say`, plus the alternatives from `search` if there were any, and ask whether to go ahead.
5. **Download.** Run `download <repo> --file <choice.file> --revision <revision>`, and add `--sha256 <choice.sha256_from_log>` when that field is not null.
6. **Follow it.** Run `status` at intervals that give about 20 updates for the whole download: at least 30 seconds and at most five minutes apart (wait with `sleep`, or `Start-Sleep` on Windows). Show each `say`. If the agent has a status or progress tool, give it `percent`. Keep going until `state` is `done`, `mismatch` or `failed`.
   - `failed`: show `say`. Running the same `download` command again resumes where it stopped.
   - `mismatch`: show `say` and stop.
7. **Second copy.** If a second-copy folder is set, run `copy <repo>`, then follow it with `status` the same way until it is `done`.
8. **Record.** Run `record <repo>` and show its `say`.
9. **Add it to the engine.** Run `register <repo>` and show its `say`. For Ollama it runs in the background: follow it with `status` until `state` is `done` or `failed`. For LM Studio, `register` links the kept file instead of copying it. It uses whichever kept copy (archive or second copy) is on the same drive as LM Studio's models folder, and prefers a copy on an SSD. If `say` warns that the linked copy is on a hard drive, pass that on: some models run much slower from a hard drive. If LM Studio could not link the file, `say` explains why and gives the copy command: ask the user before running it, because it uses the model's full size again.

## Add a kept model to an engine: "add my qwen3 4b to Ollama"

1. Find the repo with `match` or `search`, then run `check <repo>`. If it is not kept, offer to get it first.
2. Run `register <repo> --engine <the engine the user named>`, or without `--engine` to use their saved engine. Show its `say`, and follow it with `status` if it started in the background.

## Get the latest picks: "get the latest picks" or "add the latest picks to my holdout"

Also use this when the user asks for a model without naming one ("get me a good model", "what should I get").

1. Run `picks` and show its `say`. If it answers `"ok": false`, show that and stop, or offer to suggest models yourself with the warning in "Build a starter set".
2. For each pick in `latest` that is not `kept` and whose `fit` is not `too big`, newest first (only one, if the user asked for something narrower such as "the latest small model"):
   - Run `choose <repo>`. If it is gated or short of space, show `say` and skip it.
   - Show `choose`'s `say` (it includes the gentle license note) and start straight away with `download`, as in steps 5 to 9 above. Asking for the latest picks is the user's yes, so do not ask again.
3. If the main pick is too big for this machine, say so; the small-machine pick is there for that.
4. If `older_not_kept` is not empty, list those picks (date, size, fit) and ask which, if any, to get.
5. If `withdrawn_you_kept` is not empty, tell the user which kept models were withdrawn, and why.

## Build a starter set: "build my AI baseline"

For a single first model ("what should my first model be"), run `starter` and get the repo it names. For a set, run `picks` and use the picks first, one per size the machine can run. Only if the picks leave a gap, suggest a model yourself, and say clearly that your knowledge of models may be out of date and that current picks are published weekly at https://read.juricadujmovic.com. Let the user choose, then get each choice as in "Get one model".

## Quarterly refresh: "refresh my holdout"

For each row in `MANIFEST.md` in the archive folder, run `choose <repo>`. If `latest_revision` differs from the kept commit, tell the user a newer version exists, with its license. Keep the newer one only if they say yes, and never remove the old one: if the license got stricter, the old copy is the one that matters.

## Saving the engine (optional)

`record` notes the engine versions. If the user also wants the engine's installer kept, follow "Save the engine" in `MANUAL.md`.

## Report

End with the last `record` `say`. Then run `version`; if its `say` is not empty, add that one line at the very end.

If any step failed or behaved oddly, say which step and what happened, and invite the user to report it at https://github.com/Daeliel/holdout/issues/new?template=skill-problem.md, naming the model they ran this skill on. Reports from small models are especially useful.
