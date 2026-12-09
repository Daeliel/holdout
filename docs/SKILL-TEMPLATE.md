# Skill template

Copy this into `skills/<category>/<skill-name>/SKILL.md`. The folder name must match `name`: lowercase letters, numbers and hyphens only.

This file lives in `docs/` on purpose: anything named SKILL.md inside `skills/` is loaded as a real skill.

```markdown
---
name: skill-name
description: >-
  What it does, in one sentence, then when to use it, including the phrases a user would actually
  say. Under 1024 characters. Keep the ">-" line and indent every line by two spaces, so colons and
  quotes in the text cannot break the header.
license: MIT
metadata:
  version: "0.1.0"
---

# Title

Goal: what the user ends up with, and roughly what it costs in time and money.

## Rules

- Ask before every download, purchase, change or deletion.
- Never print, log or save passwords, keys or tokens.
- Anything else this skill must never do.

## Workflow

Task progress:
- [ ] 1. First step
- [ ] 2. Second step

**1. First step.** Exact instructions, with example commands for Windows, Mac and Linux where they differ.

## Report

What to tell the user at the end.
```

Anything a model would have to calculate, compare or verify belongs in a script in the skill's `scripts/` folder, written for Node.js 18 with no dependencies, with a `MANUAL.md` fallback for machines without Node. Leave only the conversation to the model.

Checklist before adding a skill to The Holdout:

1. Tested end to end on a local model, not only a frontier one.
2. Asks before anything that downloads, spends, changes or deletes.
3. No em dashes, no hype, written for someone who has never heard of the topic.
4. Added to the README index and CHANGELOG, with a link to the post that explains it.
5. Version bumped in package.json and in the skill's `metadata.version`, so readers get the update notice.
6. Scripts covered by tests in `tests/`, and `npm test` passes.
7. Installed from GitHub with `pi install git:github.com/Daeliel/holdout` and loaded with no skill warnings.
