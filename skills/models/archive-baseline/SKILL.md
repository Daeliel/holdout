---
name: archive-baseline
description: Build and maintain a personal offline archive of open AI models you can run on your own hardware, with license snapshots, pinned revisions, checksums and a backup copy. Use when the user says "archive my models", "build my AI baseline", "back up my open models", "refresh my model archive", or worries about models, licenses or download sites changing or disappearing.
license: MIT
---

# Archive your AI baseline

Goal: a set of open models the user owns outright, that keeps working if a download site, a license or a policy changes. One capable model per hardware tier, saved with the exact terms it came under, the engine that runs it, and proof the files are intact.

Typical cost: about two hours and one spare drive.

## Rules

- Ask before every download. Show the model, its size on disk and the destination first. Large models are tens to hundreds of gigabytes.
- Never print, log or save access tokens.
- Respect gated models: if a repository requires accepting terms, stop and let the user accept them in their browser.
- Prefer Apache 2.0 or MIT licensed models. Those grants cannot be withdrawn for a copy already downloaded. Flag any custom license to the user before downloading.
- Never delete an older archived model without the user's yes.

## Workflow

Task progress:
- [ ] 1. Find the hardware tiers
- [ ] 2. Pick one model per tier
- [ ] 3. Download, pinned to an exact revision
- [ ] 4. Snapshot the terms
- [ ] 5. Save the engine
- [ ] 6. Checksums and a second copy
- [ ] 7. Write the manifest
- [ ] 8. Set the quarterly refresh

**1. Find the hardware tiers.** Check what the user can run: system RAM, GPU model and VRAM (`nvidia-smi` on NVIDIA, Activity Monitor or `system_profiler` on a Mac). Map them to tiers: laptop, single GPU, and multi-GPU or large-memory machine if present. Ask where the archive should live (a spare drive or NAS path) and how much free space it has.

**2. Pick one model per tier.** For each tier, propose one strong general model that fits in memory with room for context, in a quantized format the user's engine runs (for example GGUF for llama.cpp, Ollama and LM Studio). Prefer permissive licenses. Show the shortlist with size on disk and license, and wait for the user to choose.

**3. Download, pinned to an exact revision.** Record the repository id and the exact commit hash of the revision you download, so the archive can always be matched to its source. With the Hugging Face CLI, for example: `hf download <repo> --revision <commit> --local-dir <archive>/<model>`.

**4. Snapshot the terms.** Save, next to the weights, the LICENSE file, the model card (README) and the date of download, exactly as they were on that day. If the license is a custom one, save its full text too. This is the user's proof of the terms they received the model under.

**5. Save the engine.** Record the exact version of each engine the user runs (llama.cpp release tag, `ollama --version`, LM Studio version) and save its installer or release archive into `<archive>/engines/`. A model needs a matching engine to stay usable.

**6. Checksums and a second copy.** Write SHA-256 checksums for every file (`sha256sum` on Linux, `shasum -a 256` on a Mac, `Get-FileHash` on Windows) into `checksums.txt`. Copy the whole archive to a second drive or NAS, then verify the copy against the checksums.

**7. Write the manifest.** Create `<archive>/MANIFEST.md` with one row per model: name, repository id, commit hash, license, download date, size, engine and version, location of the second copy.

**8. Set the quarterly refresh.** Tell the user to run this skill again every three months. On a refresh: check each tier for a better model, compare its license with the archived one, and if the new license is more restrictive, keep the old model alongside the new one. Update the manifest and checksums.

## Report

End with a short summary: models archived per tier, total size, licenses, where both copies live, and the date of the next refresh.
