# The Gauntlet without Node.js

This is the fallback for machines without Node.js 18 or newer.

The short version: **the Gauntlet cannot run without Node.js**, and nothing here pretends otherwise. Its trials are made by a script, from a seed, and checked by a script. A model that made up the questions and marked its own answers would be marking its own homework. So without Node.js the honest thing to do is to say so, and to help the user get Node.js if they want it.

## Rules

- Do not install anything yourself. Installing Node.js is the user's choice and the user's click.
- Do not make up trials, scores or a scorecard. No Node.js means no result.
- Do not download a model or change any setting.

## What to do

1. Tell the user in one line: "The Gauntlet needs Node.js version 18 or newer, and it isn't on this machine."
2. If `node --version` printed a version older than 18, say which version was found.
3. Ask whether they want to install it. If yes, give them these steps to do themselves:
   - Go to https://nodejs.org and download the version marked "LTS".
   - Run the installer and accept the defaults.
   - Close this terminal or assistant and open it again, so it can see the new program.
4. When they are back, run `node --version`. If it prints `v18` or higher, go to `SKILL.md` in this folder and carry on from "The script".
5. If they would rather not install it, stop here. Say that the Gauntlet was not run and that there is no result.

## Why Node.js version matters for one trial

One trial runs small programs that the model writes. From Node.js 20 on, Node itself can stop such a program from reading files or starting other programs, and the Gauntlet uses that. Node.js 18 cannot, so on 18 that one trial is skipped unless the user starts the Gauntlet themselves in a terminal and types "yes" after reading a warning. The other seven trials work the same on 18. The newest LTS version is the better choice.
