# Result file format

Every run writes one JSON file into `.holdout/gauntlet/results/` in your home folder. This page describes schema 1. A field that could not be measured is `null`, never a guess.

Files moved into `results/archive/` are kept but ignored by every command. Runs made with `--batch <name>` live in `results/<name>/` and are seen only by commands given the same `--batch`.

## Top level

| Field | Meaning |
|---|---|
| `schema` | `1` |
| `kit_version` | Version of the kit that made the file |
| `trial_set` | Number that changes whenever a generator or a check changes. Runs from different trial sets are not directly comparable |
| `seed`, `default_seed` | The seed, and whether it is the standard one for this trial set |
| `mode`, `quick` | `"quick"` or `"full"`. Quick and full runs are never compared |
| `asked_trials` | The trials this run was asked for |
| `note` | A remark the person gave with `--note`, or `null`. It is their own text and may say anything, including something about their machine |
| `started`, `finished` | Times in UTC. `finished` is `null` while a run is going or after it was cut off |
| `resumed` | How many times the run was carried on after an interruption |
| `status` | `"complete"` or `"partial"` |
| `stopped` | Why the run stopped early, or `null` |
| `engine` | `name` (`"LM Studio"`, `"Ollama"` or `"custom"`) and `version` if known. The server's address is never stored |
| `model` | `name` as the server reports it (a file path is cut down to its last part), `quantisation`, `context_length`, and `context_requested` when the kit asked the engine for one |
| `sampling` | `temperature`, `top_p`, `seed` sent with every request |
| `limits` | `token_allowance` per answer, and the watchdog for hung models: `no_output_seconds` (silence once output has started), `first_output_seconds` (wait for the first output; the same three minutes by default) and `ceiling_seconds` (the longest any one item may take) |
| `limits_hit` | List of `{ id, limit }` for items that reached a limit |
| `not_scored` | Counts: `ran_out_of_room`, `hung`, `server_error`, `box_fault` |
| `tokens` | `allowance`, `median_used`, `max_used`, `answers` (finished answers only), `approx` |
| `speed` | `tokens_per_second`, `first_token_seconds`, `seconds_per_answer`, `thinking_share`, `approx`, `requests`. Never part of a score |
| `gpu` | `null` unless `--gpu-stats` was given. Otherwise `start`, `end` (`temperature_c`, `clock_mhz`, `clock_max_mhz`) and `during` (`readings`, `every_seconds`, `median_clock_mhz`, `highest_temperature_c`). Nothing that names the card |
| `code_box` | `null` if no code was to be run. Otherwise `allowed`, and what the box test found: `level`, `files`, `programs`, `network`, `inner`, `permission_model`, `node` (major version) |
| `judged` | When ticks were last saved from the judge page, if ever |
| `trials` | One entry per trial, `t1` to `t8` |
| `scores` | The headline figures. `by_code`: T1 to T5, when all five were measured, else `by_code_partial` (`mean`, `trials`, `of`). `your_eyes`: T6 to T8, when all three were run and judged, else `your_eyes_partial`. `waiting`: how many of T6 to T8 were run and are not yet judged. `gauntlet`: all eight, and only when all eight have a score |

## A trial

| Field | Meaning |
|---|---|
| `name` | The trial's name |
| `status` | `not run`, `running`, `done`, `not measured` (every item ended unscored), `not supported` (T5 only), `interrupted` |
| `note` | Why it was skipped or is not supported, or `null` |
| `score` | The trial's score out of 100, or `null`. For T6 to T8 it is `null` until a person has judged the trial, then the automatic points plus the judged points |
| `waiting` | `true` for a T6 to T8 trial that was run and is not yet judged |
| `auto` | What code checked: `points`, `max`, `percent`, `scored`, `items`; `null` if nothing was scored. For T6 to T8 this is only the static checks and is never shown as a score on its own |
| `eyes` | `points`, `max`, `percent`, `judged`; `null` until a person has judged every scored answer |
| `items` | The item records |

## An item

| Field | Meaning |
|---|---|
| `id`, `trial`, `kind`, `level` | Which item, and whether it is `easy`, `medium` or `hard` |
| `prompt` | What the model was asked |
| `raw`, `cleaned` | The answer as it came, and with the model's thinking removed. For T7 and T8, `cleaned` is the HTML document alone, without the code fence the model put around it |
| `outcome` | `pass`, `part`, `fail`, `ran out of room`, `hung`, `server error`, `box fault` |
| `score` | 0 to 1, or `null` when the item was not scored |
| `why` | One sentence saying why it scored as it did |
| `error`, `hit_limit` | The fault or limit that ended it, if any |
| `max_tokens` | The allowance the item had |
| `seconds`, `first_token_seconds`, `first_answer_seconds` | Timings |
| `tokens` | `prompt`, `completion`, `thinking`, `approx` |
| `steps` | T5 only: the tool calls the model made and the made-up results it was sent |
| `page` | T7 and T8 only: `html` (the document as the model wrote it) and `outside` (outside addresses found in it) |
| `eyes` | T6 to T8: `checklist`, and `ticks` (a list of true and false, or `null` until judged), and `note` (one line of plain text a person may add in the judge page, at most 200 characters; absent or `null` when there is none) |

## What is never in a result file

User names, home or other folder paths, machine names, network addresses, the address of the model server, the name or memory of your graphics card, and anything from your environment. A test checks every result and report the test suite produces for these.
