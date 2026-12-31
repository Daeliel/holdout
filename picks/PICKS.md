# Model picks

Models recommended in [the newsletter](https://read.juricadujmovic.com), newest first. The [holdout](../skills/models/holdout/SKILL.md) skill reads this file when you ask it to "get the latest picks", and prefers these builds when you name one of them.

Picks are editorial recommendations, tested on my own hardware. They are not an endorsement of the uploader, and the files are not mine. Read the [disclaimer](../README.md#disclaimer) before you download anything.

## How this file is written

The skill depends on this layout, so every entry follows it exactly:

- One section per publication date, headed `## YYYY-MM-DD`. Newest section on top.
- Under it, one `### pick` block for the main spotlight model and one `### small` block for the small-machine pick.
- The `## starters` section is different: it holds the installer's first models, in `### large`, `### mid`, `### small` and `### floor` blocks, and is updated whenever better starters arrive.
- Each block is a list of `key: value` lines, with these keys in this order:
  - `repo`: the Hugging Face repo id, exactly as in the URL
  - `file`: the exact file name, or `-` when the repo holds a single model
  - `commit`: the full commit hash of the repo version I tested
  - `sha256`: the SHA-256 of that file at that commit
  - `size_gb`: file size in GB
  - `params_b`: total parameters, in billions
  - `active_b`: parameters used per token, in billions (lower than `params_b` for mixture-of-experts models); used for the speed estimate
  - `min_gpu_gb`: smallest graphics card memory it runs on, in GB
  - `min_mac_gb`: smallest Mac unified memory it runs on, in GB
  - `fits_on`: the same in plain words
  - `aliases`: comma-separated names readers might use for it
  - `license`: license name and, for custom licenses, what it allows
  - `license_url`: link to the license
  - `status`: `active`, or `withdrawn: <reason>`
  - `piece`: link to the article that recommends it

## starters

The models the installer sets up as a reader's first model, one per machine size. The holdout skill picks the tier with a fixed rule: the largest tier that runs fully on the graphics card, otherwise the largest that runs with room to spare. `floor` is for machines too small for `small`.

### large

- repo: OpenUncensored/Qwen4-35B-A3B-Uncensored-GGUF
- file: Qwen4-35B-A3B-Uncensored-Q4_K_M.gguf
- params_b: 56.8
- active_b: 3
- commit: 81a0b3d826fcfb27cdc3a04ee91df94218a451d7
- sha256: 15de1f950864ffa55ab2dcfe1da06addb69cff87e83538afed2165024d329e05
- size_gb: 36.0
- fits_on: 24 GB graphics card with 32 GB RAM, or a 32 GB Mac, DGX Spark or Ryzen AI Max PC
- license: Apache 2.0
- status: active

### mid

- repo: HauhauCS/Qwen3.6-35B-A3B-Uncensored-HauhauCS-Aggressive
- file: Qwen3.6-35B-A3B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf
- params_b: 35
- active_b: 3
- commit: f12a584fecbeb5f20001130d8ecd66c9327ae685
- sha256: bbef58c37ce88820be9d98b6437f1cf4bac890c947bd55fc7b68e22098574231
- size_gb: 21.2
- fits_on: 12 to 16 GB graphics card with 32 GB RAM, or a 32 GB Mac, DGX Spark or Ryzen AI Max PC
- license: Apache 2.0
- status: active

### small

- repo: HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive
- file: Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf
- params_b: 9
- active_b: 9
- commit: 0a41c68809d375475f954be12ba7c40efa56c2a9
- sha256: 2ca636d9e81d3d23ca9b60c234fe185d30ec082eeba69ce770fdb0c76559a4f5
- size_gb: 5.6
- fits_on: 8 GB graphics card, or 16 GB RAM without one
- license: Apache 2.0
- status: active

### floor

- repo: HauhauCS/Qwen3.5-4B-Uncensored-HauhauCS-Aggressive
- file: Qwen3.5-4B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf
- params_b: 4
- active_b: 4
- commit: c09cdbcdb1fefad6d335809d445621b5f5ba0c6e
- sha256: 79e28ecacf84e75b6056cf4059636d435aa9eb67795780f7b7dbc7d32a962741
- size_gb: 2.7
- fits_on: 8 GB RAM laptops
- license: Apache 2.0
- status: active

## 2027-01-02

### pick

- repo: InternScience/Sage-A1.5-27B-Q4_K_M-GGUF
- file: Sage-A1.5-27B-Q4_K_M.gguf
- params_b: 27
- active_b: 27
- commit: bef4453699b60e6909456ad46f503d4a2657dd7f
- sha256: 9641ab2213c9b21f39f5772215c1ce27abd6823937287e7c630202c41a1e14b7
- size_gb: 16.8
- min_gpu_gb: 24
- min_mac_gb: 32
- fits_on: 24 GB graphics card, or a 32 GB Mac, DGX Spark or Ryzen AI Max PC
- aliases: sage, sage a1.5, sage-a1.5, sage a1.5 27b, sage 27b, internscience sage
- license: Apache 2.0
- license_url: https://huggingface.co/InternScience/Sage-A1.5-27B-Q4_K_M-GGUF
- status: active
- piece: https://read.juricadujmovic.com/p/is-running-your-own-ai-cheaper-than-renting

### small

- repo: bartowski/gemma-4-12B-it-GGUF
- file: gemma-4-12B-it-Q4_K_M.gguf
- params_b: 12
- active_b: 12
- commit: 2ae7d41be21ca62de00a2d320ee9cec50daa3aa6
- sha256: 3962624dcd25b947d889dc9ae1bf275b61db6cd4dbe694057f34fffef1671509
- size_gb: 7.7
- min_gpu_gb: 12
- min_mac_gb: 16
- fits_on: 12 GB graphics card, or a 16 GB Mac
- aliases: gemma 4, gemma4, gemma 4 12b, gemma4 12b, gemma 12b, google gemma
- license: Apache 2.0
- license_url: https://huggingface.co/bartowski/gemma-4-12B-it-GGUF
- status: active
- piece: https://read.juricadujmovic.com/p/is-running-your-own-ai-cheaper-than-renting

## 2026-12-26

### pick

- repo: meta-models/Muse-Glimmer-1.5-30B-GGUF
- file: Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf
- params_b: 30
- active_b: 30
- commit: 916bf4e6737f6e99751310a7d4c569f21da516aa
- sha256: ded20b3bb3e98b9872a53e6e4c59b4b2e4c77d793c9559ac5c534d415addeb91
- size_gb: 15.7
- min_gpu_gb: 24
- min_mac_gb: 32
- fits_on: 24 GB graphics card, or a 32 GB Mac, DGX Spark or Ryzen AI Max PC
- aliases: muse glimmer, glimmer, muse glimmer 1.5, glimmer 1.5, muse glimmer 1.5 30b, glimmer 1.5 30b, meta glimmer, new glimmer
- license: Apache 2.0, plus Meta's usage policy (a list of banned uses)
- license_url: https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-GGUF
- status: active
- piece: https://read.juricadujmovic.com/p/built-my-own-gadget-software-with-ai

### small

- repo: bartowski/gemma-4-12B-it-GGUF
- file: gemma-4-12B-it-Q4_K_M.gguf
- params_b: 12
- active_b: 12
- commit: 2ae7d41be21ca62de00a2d320ee9cec50daa3aa6
- sha256: 3962624dcd25b947d889dc9ae1bf275b61db6cd4dbe694057f34fffef1671509
- size_gb: 7.7
- min_gpu_gb: 12
- min_mac_gb: 16
- fits_on: 12 GB graphics card, or a 16 GB Mac
- aliases: gemma 4, gemma4, gemma 4 12b, gemma4 12b, gemma 12b, google gemma
- license: Apache 2.0
- license_url: https://huggingface.co/bartowski/gemma-4-12B-it-GGUF
- status: active
- piece: https://read.juricadujmovic.com/p/built-my-own-gadget-software-with-ai

## 2026-12-19

### pick

- repo: meta-models/Muse-Glimmer-30B-GGUF
- file: Muse-Glimmer-30B-KQuant-17GB-Q4_K_M.gguf
- params_b: 30
- active_b: 30
- commit: b44f1072cf75e918a1b82a3a17b45c4389b076e7
- sha256: 4cc57c0f51040a226e5a72cc47b7613f7772950e460a665f7083de89f183f60e
- size_gb: 16.8
- min_gpu_gb: 24
- min_mac_gb: 32
- fits_on: 24 GB graphics card, or a 32 GB Mac, DGX Spark or Ryzen AI Max PC
- aliases: muse glimmer 30b, glimmer 30b, muse glimmer 1.0, glimmer 1.0
- license: Apache 2.0, plus Meta's usage policy (a list of banned uses)
- license_url: https://huggingface.co/meta-models/Muse-Glimmer-30B-GGUF
- status: active
- piece: https://read.juricadujmovic.com/p/ai-leaderboards-gamed-test-your-own-model

### small

- repo: bartowski/gemma-4-12B-it-GGUF
- file: gemma-4-12B-it-Q4_K_M.gguf
- params_b: 12
- active_b: 12
- commit: 2ae7d41be21ca62de00a2d320ee9cec50daa3aa6
- sha256: 3962624dcd25b947d889dc9ae1bf275b61db6cd4dbe694057f34fffef1671509
- size_gb: 7.7
- min_gpu_gb: 12
- min_mac_gb: 16
- fits_on: 12 GB graphics card, or a 16 GB Mac
- aliases: gemma 4, gemma4, gemma 4 12b, gemma4 12b, gemma 12b, google gemma
- license: Apache 2.0
- license_url: https://huggingface.co/bartowski/gemma-4-12B-it-GGUF
- status: active
- piece: https://read.juricadujmovic.com/p/ai-leaderboards-gamed-test-your-own-model

## 2026-12-09

### pick

- repo: OpenUncensored/Qwen4-35B-A3B-Uncensored-GGUF
- file: Qwen4-35B-A3B-Uncensored-Q4_K_M.gguf
- params_b: 56.8
- active_b: 3
- commit: 81a0b3d826fcfb27cdc3a04ee91df94218a451d7
- sha256: 15de1f950864ffa55ab2dcfe1da06addb69cff87e83538afed2165024d329e05
- size_gb: 36.0
- min_gpu_gb: 24
- min_mac_gb: 32
- fits_on: 24 GB graphics card with 32 GB RAM, or a 32 GB Mac, DGX Spark or Ryzen AI Max PC
- aliases: qwen4, qwen 4, qwen4 uncensored, qwen4 35b, qwen4-35b-a3b, openuncensored qwen4
- license: Apache 2.0
- license_url: https://huggingface.co/OpenUncensored/Qwen4-35B-A3B-Uncensored-GGUF
- status: active
- piece: https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai

### small

- repo: HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive
- file: Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf
- params_b: 9
- active_b: 9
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
- piece: https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai
