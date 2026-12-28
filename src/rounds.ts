// rounds.ts
//
// Purpose: Groups transcript items into rounds and decides which ones fold
//
// This module:
// - Splits items at prompts and at work that follows a finished reply
// - Keeps rounds without a reply open until a later round finishes

export type ItemKind = "prompt" | "assistant" | "tool" | "message" | "pinned" | "other";

export interface Item {
	kind: ItemKind;
	/** Assistant items only: the message ends a round with a displayable reply. */
	reply?: boolean;
	/** Assistant items only: the message belongs to the run in progress. */
	active?: boolean;
}

export interface Round {
	/** First and last item index, inclusive. */
	start: number;
	end: number;
	replyIndex: number | undefined;
	folds: boolean;
}

export function planRounds(items: readonly Item[]): Round[] {
	const rounds: (Round & { active: boolean })[] = [];
	let current: (typeof rounds)[number] | undefined;
	let start = 0;
	let wakeStart: number | undefined;
	let prompted = false;

	items.forEach((item, index) => {
		if (item.kind === "prompt") {
			current = undefined;
			wakeStart = undefined;
			prompted = true;
			start = index + 1;
			return;
		}
		if (item.kind === "message" && !(prompted && !current)) wakeStart ??= index;
		if (item.kind !== "assistant" && item.kind !== "tool") return;
		if (!current || current.replyIndex !== undefined) {
			const first = !current && prompted ? start : (wakeStart ?? index);
			current = { start: first, end: index, replyIndex: undefined, folds: false, active: false };
			rounds.push(current);
		}
		wakeStart = undefined;
		current.end = index;
		current.active ||= item.active === true;
		if (item.kind === "assistant" && item.reply && !item.active) current.replyIndex = index;
	});

	let finishedLater = false;
	for (const round of rounds.toReversed()) {
		finishedLater ||= round.replyIndex !== undefined && !round.active;
		round.folds = finishedLater;
	}
	return rounds.map(({ active: _active, ...round }) => round);
}
