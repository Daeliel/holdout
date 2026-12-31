# The Holdout

**Free tools to own your AI and the devices you paid for.**
Skills, apps, unlocks and models from my lab, built and backed up on my own hardware.

```text
     ▄▄▄▄   ▄▄▄▄   ▄▄▄▄   ▄▄▄▄   ▄▄▄▄   ▄▄▄▄   ▄▄▄▄   ▄▄▄▄   ▄▄▄▄   ▄▄▄▄
 ░▒▓██████████████████████████████████████████████████████████████████████▓▒░

                       ──═══════[  t  h  e  ]═══════──

   ██    ██   ▄████▄   ██        ██████▄    ▄████▄   ██    ██  ████████
   ██▓   ██▓ ██▀  ▀██  ██▓       ██   ▀██  ██▀  ▀██  ██▓   ██▓  ▓▓██▓▓▓▓
   ██▄▄▄▄██▓▒██    ██▓ ██▓▒      ██    ██▓ ██    ██▓ ██▓▒  ██▓▒  ▒██▓▒▒▒▒
   ██▀▀▀▀██▓▒██    ██▓▒██▓▒░     ██    ██▓▒██    ██▓▒██▓▒░ ██▓▒░  ██▓▒░░░░
   ██▓▓▓▓██▓▒██▄  ▄██▓▒██▓▒░     ██   ▄██▓▒██▄  ▄██▓▒██▄▒░▄██▓▒░  ██▓▒░
   ██▓▒▒▒██▓▒░▀████▀▓▓▒████████  ██████▀▓▓▒░▀████▀▓▓▒░▀████▀▓▓▒░  ██▓▒░
    ▓▓▒░░░▓▓▒░ ▓▓▓▓▓▓▒▒░▓▓▓▓▓▓▓▓  ▓▓▓▓▓▓▓▒▒░ ▓▓▓▓▓▓▒▒░ ▓▓▓▓▓▓▒▒░   ▓▓▒░
     ▒▒░   ▒▒░  ▒▒▒▒▒▒░░ ▒▒▒▒▒▒▒▒  ▒▒▒▒▒▒▒░░  ▒▒▒▒▒▒░░  ▒▒▒▒▒▒░░    ▒▒░
      ░░    ░░   ░░░░░░   ░░░░░░░░  ░░░░░░░    ░░░░░░    ░░░░░░      ░░

                     ·  Run it  ·  Keep it  ·  Own it  ·

 ░▒▓██████████████████████████████████████████████████████████████████████▓▒░
     ▀▀▀▀   ▀▀▀▀   ▀▀▀▀   ▀▀▀▀   ▀▀▀▀   ▀▀▀▀   ▀▀▀▀   ▀▀▀▀   ▀▀▀▀   ▀▀▀▀
```

The full release notes, 90s style: [holdout.nfo](holdout.nfo) (or [holdout-dos.nfo](holdout-dos.nfo) for a real NFO viewer)

Every kit here is free, open and runs on hardware you own. Each one links to the piece that explains why it exists and when to use it. Those pieces live in my newsletter: [read.juricadujmovic.com](https://read.juricadujmovic.com).

## Read before you install

Skills can tell an AI agent to run commands on your machine. Read a skill before you install it. Every skill in The Holdout asks before it downloads, changes or deletes anything, and none of them handle your passwords or access tokens. The one exception is on purpose: when you tell the holdout skill to "get the latest picks", that is your yes, and it starts the downloads right away while showing you each one so you can stop it.

The holdout skill also runs a small script of mine, [holdout.mjs](skills/models/holdout/scripts/holdout.mjs), when your computer has Node.js 18 or newer (every Pi install does). It has no outside dependencies and fits in one read, so you can check exactly what it does. Without Node.js, the skill falls back to plain step-by-step instructions ([MANUAL.md](skills/models/holdout/MANUAL.md)).

The gauntlet skill runs its own script, [gauntlet.mjs](skills/models/gauntlet/scripts/gauntlet.mjs), also with no outside dependencies. It talks only to the model server on your own machine. One of its trials has the model write small pieces of code and then runs them to test them, so it asks you first, every run, and runs that code in a box with no access to your files. That lowers the risk - it isn't a guarantee. What the box does and doesn't block is in [SAFETY.md](skills/models/gauntlet/docs/SAFETY.md).

## Works best with a capable model

Skills are instructions that an AI model reads and carries out, so the result depends on the model running them. I write every skill to work on small local models as well as large ones, but small models still misread steps more often. If a skill fails, gets stuck or does something odd, [report it](https://github.com/Daeliel/holdout/issues/new?template=skill-problem.md) and name the model you used. Those reports are how the skills get sturdier.

## What's inside

| Kit | Type | What it does | The story behind it |
|---|---|---|---|
| [holdout](skills/models/holdout/SKILL.md) | Skill | Type `get <model name>`, `get the latest picks` or `add <model name> to my holdout`, and the model is yours for good: saved to your own drive with its license, a pinned version, checksums and a backup copy. Say it however you like: get, save, download, keep, archive | [Read the piece](https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai) |
| [gauntlet](skills/models/gauntlet/SKILL.md) | Skill | Type `run the gauntlet on <model name>` or `test my model`, and the model you run on your own computer goes through the same eight trials every time: following instructions, reasoning, reading a document, writing code, using tools, describing a picture, building an app and building a game. You get a scorecard, and nothing leaves your machine. Works with LM Studio and Ollama. [How it works](skills/models/gauntlet/README.md) | [The AI leaderboards are gamed](https://read.juricadujmovic.com/p/ai-leaderboards-gamed-test-your-own-model) |
| [Rent or own?](apps/rent-or-own/README.md) | App | One web page that shows what your AI costs you a month, three ways side by side: by the token on a closed model, by the token on an open-weights model, and on a machine you own, electricity included. Enter the price of your monthly plan and it becomes the fourth number. It fetches today's prices from OpenRouter's public price list, tells you which is cheapest for the amount you use, and says so when the answer is "keep renting". Nothing you type leaves the page, and there is nothing to install: [open the page](https://daeliel.github.io/holdout/apps/rent-or-own/), or download [the file](apps/rent-or-own/index.html) and double-click it | In the newsletter on January 2 |

### Also from the lab (separate repos)

| Project | What it does |
|---|---|
| [pi-client](https://github.com/Daeliel/pi-client) | A toolkit for the Pi coding agent that lets a small local model carry a whole build on its own: it writes a blueprint, builds it step by step, tests each step, looks things up on the web and shows you what it made, while its guardrails keep the model from looping, faking results or breaking things |
| [Viture HUD](https://github.com/Daeliel/viture-hud) | Turns VITURE XR glasses into a sharp, private second screen on Windows PCs, including through an HDMI adapter |

## Want a kit?

Tell me what you rent today that you would rather own: [request a kit](https://github.com/Daeliel/holdout/issues/new?template=kit-request.md). The best requests become kits, and the stories behind them become newsletter pieces.

## The easy way: one installer (Windows)

1. Download this repository: the green **Code** button, then **Download ZIP**. Unzip it anywhere.
2. Double-click **install-windows.bat**.

It checks what your computer already has, shows you a plan, and asks before every install or change. It can set up LM Studio (or use your Ollama), the Pi agent, these skills, the pi-client guardrails and a first model sized for your computer. It ends by testing that everything works and opening a short guide.

- **Windows may warn you** with "Windows protected your PC", because the file is not signed. Click **More info**, then **Run anyway**. Read [installer/install.ps1](installer/install.ps1) first if you want to see exactly what it does.
- **Try it without changing anything:** run `install-windows.bat -DryRun` from a Command Prompt in the unzipped folder.
- **Remove it:** `install-windows.bat -Uninstall` removes only what the installer added. Your models stay.
- **Mac and Linux:** an installer is coming. Until then, follow the steps below.

## How to install the skills

With [Pi](https://pi.dev):

```
pi install git:github.com/Daeliel/holdout
```

To get the latest version later:

```
pi update --extensions
```

You only need that for changes to the skills themselves. New model picks reach you without updating, because the skill reads them fresh from this repository every time it runs. The skill also tells you when a newer version is out.

The skills follow the open [Agent Skills](https://agentskills.io/specification) format, so they also work in other agents that read it. You can also copy a single skill folder into your agent's skills directory.

## Layout

- `skills/` agent skills
- `apps/` small AI tools
- `devices/` unlocking and enhancing hardware you own
- `models/` model cards, training notes and checksums for models I train (weights are linked, never stored here)
- `lab/` everything else
- `tests/` automated tests for the scripts (`npm test`)
- `picks/` the models recommended in the newsletter, newest first ([PICKS.md](picks/PICKS.md))
- [PROMISES.md](PROMISES.md) every promise made in the newsletter, when I check it next, and whether I kept it

## Disclaimer

Everything here is provided as is, without warranty of any kind. I test what I recommend on my own hardware and take every precaution I reasonably can, but things can still go wrong: an uploader can change a file, a model can behave in ways I did not see, and an AI agent can misread a skill.

You decide what you download, install and run, and that responsibility stays with you. I accept no liability for any loss or damage from using the kits, skills or model picks in this repository, or from any model, file or code you download through them. Models come from third parties and carry their own licenses; respecting those licenses is up to you. Model picks are editorial recommendations, not endorsements of the people who published the files.

## License

Everything in this repository is MIT licensed unless a folder says otherwise. Models carry their own license, which can be limited by the license of the model they were built on. Check each model card.

The Holdout name and the rampart logo belong to Jurica Dujmović and are not covered by the MIT license. You're welcome to use them to link to or write about The Holdout, but not to brand your own project or product.

*Not your weights, not your AI.*
