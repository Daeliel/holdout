# Model picks

Models recommended in [the newsletter](https://read.juricadujmovic.com), newest first. The [keep](../skills/models/keep/SKILL.md) skill reads this file when you ask it to "keep the latest picks", and prefers these builds when you name one of them.

Picks are editorial recommendations, tested on my own hardware. They are not an endorsement of the uploader, and the files are not mine. Read the [disclaimer](../README.md#disclaimer) before you download anything.

## How this file is written

The skill depends on this layout, so every entry follows it exactly:

- One section per publication date, headed `## YYYY-MM-DD`. Newest section on top.
- Under it, one `### pick` block for the main spotlight model and one `### small` block for the small-machine pick.
- Each block is a list of `key: value` lines, with these keys in this order:
  - `repo`: the Hugging Face repo id, exactly as in the URL
  - `file`: the exact file name, or `-` when the repo holds a single model
  - `commit`: the full commit hash of the repo version I tested
  - `sha256`: the SHA-256 of that file at that commit
  - `size_gb`: file size in GB
  - `min_gpu_gb`: smallest graphics card memory it runs on, in GB
  - `min_mac_gb`: smallest Mac unified memory it runs on, in GB
  - `fits_on`: the same in plain words
  - `aliases`: comma-separated names readers might use for it
  - `license`: license name and, for custom licenses, what it allows
  - `license_url`: link to the license
  - `status`: `active`, or `withdrawn: <reason>`
  - `piece`: link to the article that recommends it

## 2026-12-09

### pick

- repo: dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF
- file: Qwen4-35B-A3B-Q4_K_M.gguf
- commit: f4567a7351aac5b54456f2c1d3d7eaecbde0ca36
- sha256: a7254fdeb94baa5f4f89c28f4c818b27c8042d0fde027da1795ff01ed7f2b42a
- size_gb: 37.4
- min_gpu_gb: 24
- min_mac_gb: 32
- fits_on: 24 GB graphics card or 32 GB Mac
- aliases: qwen4, qwen 4, qwen4 uncensored, qwen4 35b, qwen4-35b-a3b, dealign qwen4
- license: DealignAI Community Model License v0.3 (personal, research and internal business use; hosting it as a service needs a written agreement)
- license_url: https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF/blob/main/LICENSE
- status: active
- piece: https://read.juricadujmovic.com

### small

- repo: HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive
- file: Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf
- commit: 0a41c68809d375475f954be12ba7c40efa56c2a9
- sha256: 2ca636d9e81d3d23ca9b60c234fe185d30ec082eeba69ce770fdb0c76559a4f5
- size_gb: 5.6
- min_gpu_gb: 8
- min_mac_gb: 16
- fits_on: 8 GB graphics card, 16 GB Mac, or 16 GB laptop without a graphics card (slower)
- aliases: qwen3.5 9b, qwen 3.5 9b, qwen3.5 9b uncensored, qwen 9b uncensored, small uncensored qwen, hauhau qwen
- license: Apache 2.0
- license_url: https://huggingface.co/HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive
- status: active
- piece: https://read.juricadujmovic.com
