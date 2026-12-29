# src

## Vocabulary

- Round: one prompt or wake-up message, the work that follows and its final reply.
- Strip: the one-line summary shown in place of folded work.
- Archive: rounds that compaction dropped from Pi's chat, rebuilt from the session file.
- Policy: `rounds.ts` owns round boundaries and the fold decision.
- Infrastructure: `document-slot.ts` owns the dependency on Pi's component tree.

## Files

- `archive.ts`: Rebuilds the chat components that compaction removed from the transcript
- `document-slot.ts`: Finds the transcript in Pi's component tree and mounts a view over it
- `fold-strip.ts`: Renders the one-line summary that stands in for folded work
- `index.ts`: Connects the folded transcript to Pi's session events and controls
- `reply.ts`: Extracts the final reply from an assistant message
- `rounds.ts`: Groups transcript items into rounds and decides which ones fold
- `timing.ts`: Looks up when each assistant step ended in the session record
- `transcript-fold.ts`: Projects Pi's chat components into a transcript with folded rounds
