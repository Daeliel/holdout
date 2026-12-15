# The Gauntlet

A free test kit for AI models you run on your own computer. It puts a model through the same eight trials every time and gives you a scorecard. Nothing leaves your machine, and it needs nothing installed beyond Node.js.

It works with open-weights models (models whose files you can download and keep) served by LM Studio or Ollama.

## What you need

- A model loaded in **LM Studio** (with its local server switched on) or in **Ollama**.
- **Node.js** version 20 or newer. Version 18 works too, with one trial skipped (see "Running code a model wrote").
- No packages to install. The kit has no dependencies.

## Run it

```
node skills/models/gauntlet/scripts/gauntlet.mjs
```

It finds your model servers, asks which model to test, asks once whether it may run code the model writes, and goes. When it is done it prints a scorecard and opens a report in your browser.

The time left is shown from the first finished answer on. A model that sends nothing for three minutes is given up on for that item (`--timeout` changes this).

A run can be stopped with Ctrl+C. What it has measured is saved after every answer, and `run --resume` carries on from there.

## The eight trials

| | Trial | What the model is asked to do |
|---|---|---|
| T1 | Follow the brief | Small tasks with strict rules about the form of the answer |
| T2 | Think it through | Problems with a worked-out answer: sums, dates, ordering |
| T3 | Read and report | Pull facts from a document, summarise it, and say "not stated" when the answer is not there |
| T4 | Write a script | Small JavaScript functions, checked by hidden tests |
| T5 | Use a tool | Pick the right tool, fill in its arguments, use what it sends back |
| T6 | Describe a picture | Write a prompt for an image model from a brief |
| T7 | Build an app | A small web app in one file |
| T8 | Build a game | A small browser game in one file |

T1 to T3 are the **basics**: every model worth keeping should pass them. The later trials are where models pull apart.

The questions are made fresh from a number called the seed, and the right answers are worked out by the kit at the time. There is no list of questions and answers to memorise. Everyone who uses the same kit version and the standard seed gets the same items, which is what makes two scorecards comparable.

## Quick and full

- The **quick run** is what you get by default: one easy, one medium and one hard item in each of T1 to T6, one app and one game. About 15 to 20 minutes for a 9B model that thinks a lot before it answers; a few minutes for a model that does not.
- `--full` runs every item. This can take well over an hour.

Quick and full results are different measurements. Every score says which it is, and the two are never shown side by side.

## Reading the scorecard

- Each trial is scored out of 100. **Scored by code (T1-T5)** is the mean of the five trials that code can mark by itself.
- **Your eyes (T6-T8).** A picture prompt, an app and a game can only be judged by a person. Until you have judged them these three trials show "waiting for your eyes": no number and no bar. What code could check about them (is the file whole, are the right parts there) is shown as "checks passed", never as a score. Run `judge` (below), look at what the model made, and tick the checklists.
- The single **Gauntlet score** is the mean of all eight trials, and appears only when all eight have a score. An unjudged trial never counts towards anything.
- **Not scored.** An answer that ran out of room (used the whole token allowance), hung, or was lost to a server fault is not counted as right or wrong. The scorecard says how many there were, and a trial that is missing items shows it: `100 (8 of 10 items)`.
- **Speed** is shown beside the scores and is never part of one. It depends on your hardware, on what else is using your graphics card, and on how hot the card is.
- The scores describe **this model file, at this quantisation** (how far the file was compressed), **on this machine, with these settings**. They are not comparable with any public leaderboard.

How each answer is checked, and what the checks forgive, is in [docs/SCORING.md](docs/SCORING.md).

## Commands

The script is `skills/models/gauntlet/scripts/gauntlet.mjs`. Below, and in the kit's own messages, `node gauntlet.mjs` stands for `node` followed by the path to that file.

```
node gauntlet.mjs                    find servers, ask which model, run, open the report
node gauntlet.mjs run --model NAME   test one model; part of the name is enough
node gauntlet.mjs run --full         every item
node gauntlet.mjs run --resume       carry on with an interrupted run
node gauntlet.mjs judge              look at what the model made for T6 to T8 and tick the checklists
node gauntlet.mjs judge --model NAME the same, for the latest run of one model
node gauntlet.mjs compare            your runs side by side
node gauntlet.mjs report             rebuild and open the report of the latest run
node gauntlet.mjs report --share     also write a scorecard with the scores only, safe to post
node gauntlet.mjs list               past runs
node gauntlet.mjs help               every option
```

Useful options for `run`: `--note "..."` (a remark of your own on the scorecard), `--batch NAME` (keep a set of runs together, apart from the rest), `--ceiling MINUTES` (the longest one item may take; 30 unless you say otherwise), `--timeout SECONDS` (how long a model may send nothing), `--fresh` (a new set of items), `--seed N` (repeat one set), `--trials t1,t4` (only some trials), `--gpu-stats` (note the graphics card's temperature and clock speed during the run), `--run-code` and `--no-code` (answer the code question in advance).

## Running code a model wrote

One trial (T4) has the model write small JavaScript functions, and the kit runs them to test them. That is the one risky thing this kit does, so:

- It asks first, once per run. "No" skips T4 and marks it "not run".
- The code runs in a box: a separate process with no access to your files or to other programs, an empty temporary folder, a few seconds and 64 MB of memory, and then it is stopped.
- Before it asks, the kit tests the box on your machine and tells you what was really blocked.
- On Node.js 18 the box is weaker, so T4 is skipped unless you start the kit yourself in a terminal with `--run-code` and type "yes".

**This lowers the risk. It is not a guarantee.** The details, including what is and is not blocked on which version of Node.js, are in [docs/SAFETY.md](docs/SAFETY.md).

Apps and games (T7 and T8) are never run by the kit. You see them in your browser, each inside a sandboxed frame that cannot reach the network or your files.

## Privacy

- The kit talks to the model server on your own machine and to nothing else. It has no telemetry and no update check.
- A server on another machine needs `--allow-remote`, with a warning that your prompts will travel to it.
- Result files and reports hold no user name, no folder path, no machine name and no network address. Nothing about your hardware is recorded unless you pass `--gpu-stats`, and then only the graphics card's temperature and clock speed.
- Results live in a folder called `.holdout/gauntlet` in your home folder, never inside the kit.

## What was tested, and what was not

Tested: Windows, Node.js 24 and Node.js 18, LM Studio and Ollama, with models of 4B, 9B and 30B.

Not tested: macOS, Linux, Node.js 20 and 22, graphics cards other than Nvidia (for `--gpu-stats`), and model servers other than LM Studio and Ollama. The kit is written to work on them, and its tests run without a model, but nobody has yet watched it do so.

## For developers

```
npm test
```

runs every test, with no model needed. The result file format is in [docs/RESULT-SCHEMA.md](docs/RESULT-SCHEMA.md). What is planned next is in [docs/ROADMAP.md](docs/ROADMAP.md).

MIT License.
