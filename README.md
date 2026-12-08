# The Keep

**Free tools to own your AI and the devices you paid for.**
Skills, apps, unlocks and models from my lab.

**Anything you take from The Keep, you keep.**

Every kit here is free, open and runs on hardware you own. Each one links to the piece that explains why it exists and when to use it. Those pieces live in my newsletter: [read.juricadujmovic.com](https://read.juricadujmovic.com).

## Read before you install

Skills can tell an AI agent to run commands on your machine. Read a skill before you install it. Every skill in The Keep asks before it downloads, changes or deletes anything, and none of them handle your passwords or access tokens.

## What's inside

| Kit | Type | What it does | The story behind it |
|---|---|---|---|
| [archive-baseline](skills/models/archive-baseline/SKILL.md) | Skill | Builds an offline archive of open AI models you can run, with license snapshots, pinned versions, checksums and a backup copy | [Read the piece](https://read.juricadujmovic.com) |

### Also from the lab (separate repos)

| Project | What it does |
|---|---|
| [pi-client](https://github.com/Daeliel/pi-client) | Guardrails that keep small local models from looping, faking results or breaking things, for the Pi coding agent |
| [Viture HUD](https://github.com/Daeliel/viture-hud) | Turns VITURE XR glasses into a sharp, private second screen on Windows PCs, including through an HDMI adapter |

## How to install the skills

With [Pi](https://pi.dev):

```
pi install git:github.com/Daeliel/the-keep
```

The skills follow the open [Agent Skills](https://agentskills.io/specification) format, so they also work in other agents that read it. You can also copy a single skill folder into your agent's skills directory.

## Layout

- `skills/` agent skills
- `apps/` small AI tools
- `devices/` unlocking and enhancing hardware you own
- `models/` model cards, training notes and checksums for models I train (weights are linked, never stored here)
- `lab/` everything else

## Where The Keep lives

The Keep is built on my own hardware and backed up to my own storage. GitHub is where you get it, but it is never the only copy. If this repo ever disappears, I can put it back up elsewhere, and I will say where in my newsletter.

## License

Everything in this repository is MIT licensed unless a folder says otherwise. Models carry their own license, which can be limited by the license of the model they were built on. Check each model card.

*Not your weights, not your AI.*
