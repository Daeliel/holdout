# Changelog

New kits and changes, newest first.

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
