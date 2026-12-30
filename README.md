# pi-round-fold

Shows a Pi round in full while the agent works, then folds it to one line above
the final reply, like threads in T3 Code.

```text
 fix the failing test

 ▸ Worked for 3m 12s · 14 tools · 1 failed · 14:32

 The test compared local time with UTC. It passes now.
```

```sh
pi install git:github.com/PopCat19/pi-round-fold
```

## Controls

| Action                        | Control                                        |
| ----------------------------- | ---------------------------------------------- |
| Open or fold the latest round | `Alt+W` or `/round-fold`                       |
| Open or fold any round        | Click its line in fullscreen mode              |
| Open or fold every round      | `/round-fold expand` or `/round-fold collapse` |

`Ctrl+O` still controls how much tool output an open round shows.

## What folds

- Thinking, tool calls, commentary, notices and extension messages fold.
- Prompts, final replies, `!` commands and compaction summaries stay visible.
- A failed or aborted round stays open until a later round finishes.
- A prompt sent while the agent works stays visible and gets its own line.
- Work started by an extension message, such as a finished subagent, is its own round.

The line ends with the local time the round finished. Rounds from another day also show
the date, such as `Dec 29 14:32`.

## After compaction

Pi removes earlier messages from the chat when it compacts. This extension rebuilds them
from the session file and shows them as folded rounds above the kept messages, including
after a resume or `/reload`. The model still sees only the summary and the kept messages.

Rebuilding runs once per compaction and once when a compacted session opens. A session with
2,000 removed entries took 1.4 seconds.

Cards that extensions add with `appendEntry` are not rebuilt. After a resume, old results
from extension tools use Pi's plain layout until that tool appears in the kept messages or
runs again before the next rebuild.

## Replies stuck in reasoning

Some models end a round without leaving their reasoning block. The reasoning is then
shown as the reply, and the line says `reply recovered from reasoning`. Reasoning that
leaks into a reply through `<think>`, `<thinking>`, `<thought>` or `<reasoning>` tags
folds with the rest of the work.

Folding changes only the display. Session files and model context are untouched.

## Compatibility

Tested with Pi 1.11.0 in regular and fullscreen mode. Pi has no API for the transcript,
so the extension finds it by the shape of Pi's component tree. If a Pi update changes
that shape, a warning appears and rounds stay unfolded.

Regular mode redraws the terminal scrollback when a round folds. Other extensions that
fold the transcript are untested alongside this one.

## Development

```sh
npm install
npm run check
npm test
```
