# pi-round-fold

Shows a Pi round in full while the agent works, then folds it to one line above
the final reply, like threads in T3 Code.

```text
 fix the failing test

 ▸ Worked for 3m 12s · 14 tools · 1 failed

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
