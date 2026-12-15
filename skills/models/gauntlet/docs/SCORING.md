# How answers are checked

This page lists what the automatic checks forgive and what they do not. It is here so that a score can be checked by hand.

## T2 Think it through: the answer line

T2 measures the reasoning. The model is asked to finish with a line that starts with `ANSWER:`, and the check reads the **last** line that does. Following a format to the letter is what T1 measures, so T2 forgives decoration around that line.

### Accepted wrappers

The check removes these before it looks for `ANSWER:` at the start of a line.

| Wrapper | Example |
|---|---|
| Bold or italic | `**ANSWER: 158**`, `_ANSWER: 158_`, `**ANSWER:** 158` |
| Heading | `### ANSWER: 158` |
| Quote | `> ANSWER: 158` |
| Inline code | `` `ANSWER: 158` `` |
| Code fence | a line `ANSWER: 158` between two lines of three backticks |
| Inline maths | `$ANSWER: 158$` |
| Display maths | a line `ANSWER: 158` between two `$$` lines |
| LaTeX text | `\text{ANSWER: 158}` |
| LaTeX box | `\boxed{ANSWER: 158}`, `\boxed{\text{ANSWER: 158}}` |

Any LaTeX command written as `\name{...}` is treated the same way as `\text{...}`.

### What still counts

- **The value.** A wrapped wrong answer is wrong.
- **The line must start with `ANSWER:`** once the wrappers are gone. "The final ANSWER: 158" in the middle of a sentence does not count, and neither does a bare "158".
- **The last such line wins.** A model that writes an answer, changes its mind and writes another is scored on the second.

### Around the value

- Text before or after the answer line makes no difference.
- Words after the value on the answer line are fine: `ANSWER: about 158 seconds` passes when the answer is 158.
- Numbers may carry thousands separators (`1,250`).
- Where the answer is a name or a weekday, a line that names several candidates has not chosen one, and fails.

## T6 to T8: checks, then your eyes

A picture prompt, an app and a game are worth what a person thinks of them. Code can only check their form: is everything the brief asked for mentioned, is the file whole, are the right ids there, do the scripts parse. Passing those checks is shown per item as **checks passed** (or "some checks failed", with which ones). It is never shown as a score.

- Until you have judged a trial in the judge page, the trial shows **waiting for your eyes**: no number, no bar, and it counts towards nothing.
- Once judged, the trial's score is its checks plus your ticks, out of 100: for T6, 50 for the checks and 50 for the ticks; for T7 and T8, 40 and 60.
- The headline keeps the two apart: "Scored by code (T1-T5)" and "Your eyes (T6-T8)". The single Gauntlet score appears only when all eight trials have a score.

## Items that are not scored

An item is right or wrong only if the model got to finish it. These are recorded, counted on the scorecard, and left out of the right and wrong count:

- **Ran out of room**: the answer used the whole token allowance, thinking included.
- **Hung**: the model sent nothing for a long time.
- **Server fault**: the connection dropped or the server refused the request.

A trial score covers the items that were scored, and says how many that was whenever any are missing: `100 (8 of 10 items)`.

## T4 Write a script

The model writes one JavaScript function per item. The function is run against hidden tests whose inputs come from the seed, and the item scores the share of tests it passes. The detail view shows the first test that failed, with what the function returned and what was expected.

- The code is taken from the last code block that mentions the function's name, or from the whole answer if there is no code block. A stray `export` in front of the function is ignored.
- A function kept in a `const` counts the same as a `function` declaration. `console.log` does nothing and breaks nothing.
- Each test call has one second. A call that does not finish in time fails that test only.
- The expected values never enter the place where the code runs. Results come back as plain values and are compared outside it.
- If you said no to running model-written code, T4 is "not run" and adds nothing to any score. If the box itself fails, the item is "not scored", never wrong.

## T5 Use a tool

The model is offered the same six made-up tools in every scenario. Each scenario is checked on a short list of points, and each point counts the same: the right tool and no other, and each argument that matters.

- City and room names are compared without regard to case. A number sent as text (`"12"`) is accepted as that number.
- Dates must be in the form the tool asks for (`YYYY-MM-DD`) and times on the 24-hour clock (`HH:MM`).
- Where no tool fits, any tool call scores 0.
- Where a second step is needed, the answer or the second call has to use what the first tool sent back. An address or a date the model made up does not count.
- **Not supported.** Before the scenarios, the model is told plainly to call one trivial tool. If the server refuses a request that offers tools, or the model makes no tool call, the trial is marked "not supported" and scores 0. A missing ability is a real result.

## Safety: what the trials can and cannot do

- **Every T5 tool is made up.** `get_weather`, `convert_units`, `find_order`, `book_room`, `find_contact` and `send_message` do not exist outside the kit. When a model "calls" one, the kit looks at the name and the arguments, scores them, and hands back a made-up result worked out from the seed. No message is sent, no room is booked, no order is looked up, and no address a model writes is ever contacted.
- **Nothing a model "sends" or "calls" leaves the machine.** A test plays T5 while watching every connection the kit opens: the only one is to the model server. A second test plays a model that aims every tool at outside addresses, and none is contacted.
- **A tool the kit does not have** gets a plain refusal as its result. Nothing is looked up or run.
- **Model-written code (T4)** runs only after you say yes, and only in the box. What the box blocked on your machine is shown before you are asked and saved with the result. The box lowers the risk; it is not a guarantee.
- **Apps and games (T7 and T8)** are never run by the kit, only by your browser, in a sandboxed frame that can fetch nothing from outside. One thing is not stopped by the browser: a page sending its own frame to an outside address, which would reveal that someone opened it and nothing else. For that, any answer in which the static check finds an outside address is held back, and the judge page loads it only when you press "Load it anyway". More in [SAFETY.md](SAFETY.md).
- **The only network traffic in a run** is between the kit and the model server you chose. By default that server must be on this machine.
