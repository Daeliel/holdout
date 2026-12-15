# Safety: what the kit runs, and what stops it

The Gauntlet handles text that a model wrote. Most of it is only ever read. Two kinds are different: the functions of trial T4, which the kit runs, and the apps and games of T7 and T8, which your browser runs. This page says what protects you in each case, and where the protection ends.

**Boxing lowers the risk. It is not a guarantee.** If you would not run a small program from a stranger under these limits, say no when the kit asks. T4 is then skipped and everything else still runs.

## The rule behind all of it

A model's output is data, never instructions. Nothing a model writes changes what the kit does, reads or writes, beyond the record of that model's own answer. Its text is never used as a file name, a command, an option or a piece of a web page.

## T4: functions the model wrote

The kit runs each function to test it, and only after you have said yes.

### The two fences

1. **The process fence.** Each function runs in its own Node.js process, started with Node's permission model where your Node has one. That process cannot read or write your files, start other programs, start worker threads or load add-ons. It starts in an empty temporary folder, with a bare environment, at most 64 MB of memory and a cap on how much it may print. Each test call gets one second. When its time is up the process is stopped, whatever it is doing, and the folder is deleted.
2. **The inner fence.** Inside that process, the model's code runs in a separate context that has no way to load modules, no `process`, no `fetch`, and no way to build new code from text. Node's own documentation says this kind of context is **not a security boundary**, so the kit treats it as a second fence and never as the only one by choice.

Only plain values cross the border. Arguments go in as text and results come back as text. The expected results never enter the process, so the model's code can neither read them nor print itself a pass.

### What is blocked on which Node.js

| Node.js | Files and other programs | Network | What the kit does |
|---|---|---|---|
| 18 | inner fence only | inner fence only | T4 is "not run". It runs only if you start the kit yourself in a terminal with `--run-code` and type "yes" after the warning. An assistant can never do this for you |
| 20 to 24 | blocked by Node | inner fence only | Asks once, and tells you exactly this |
| 25 and newer | blocked by Node | expected to be blocked by Node; not tested | Asks once, and tells you what its own test found |

The table is a guide. Before asking, the kit **tests the box on your machine**: it tries to read a file, write a file, start a program and open a connection from inside, and tells you what was really blocked. That finding is saved in the result file.

Note the middle row. On Node.js 20 to 24, Node's permission model does not cover the network, so there the inner fence is all that stands between the model's code and a connection. The kit's tests include a function that tries sixteen known ways out of the inner fence, and with anything it gets tries to read a file, write a file, start a program and connect; none succeeds. That is good evidence, not proof.

### What is not protected

- A flaw in Node.js itself, or a way out of the inner fence that nobody knows yet.
- On Windows, every new process is handed a short list of variables by Windows itself (your user name, your profile folder, the program search path). The kit cannot switch that off. The model's code cannot see them through the inner fence.
- Your processor for a few seconds, and 64 MB of memory.

## T5: tools

Every tool in T5 is made up. When a model "calls" `send_message` or `find_order`, the kit looks at the name and the arguments, scores them, and hands back a made-up result worked out from the seed. No message is sent and no address is contacted. A test watches every connection during T5 and finds only the one to the model server.

## T7 and T8: apps and games

The kit never runs these. Its automatic checks only read them: it searches the text, and it compiles each script to see whether it parses, which does not execute it.

You see them in the judge page, which your browser opens from a small server on your own machine.

- Each answer loads in a **sandboxed frame**: scripts may run, and nothing else is allowed. No access to the page around it, no forms, no popups, no storage.
- The answer is served under a **content policy** that allows inline script and style and nothing from anywhere else: no outside script, image, font, fetch, form or frame.
- The server listens on your machine only (127.0.0.1), on a port picked at random, refuses requests that are not addressed to it by that name, and accepts your ticks only with a one-time token that a framed page cannot read.

Checked in a real browser (Chrome): a page that tried an outside script, image, stylesheet, fetch, form, popup, frame, socket and beacon got none of them out of the judge page, while the same page with no protection made eight outside requests.

### The limit

A page in a sandboxed frame may still be able to send **its own frame** to an outside address. That would tell the address that someone opened the page, and nothing more: the frame holds no cookies, no storage and nothing of yours. No browser setting is relied on to stop this. What the kit does about it is accepted as the protection for this case:

- the static check flags **any** outside address in an answer, wherever it appears;
- the judge page shows the addresses it found and does **not load** a flagged answer until you press "Load it anyway".

This is a known and accepted limit, not an oversight. An answer that hides an address so well that the static check misses it could still do this. If that worries you, judge with the network cable out: everything in the kit works offline.
