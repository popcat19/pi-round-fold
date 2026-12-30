// fold-strip.ts
//
// Purpose: Renders the one-line summary that stands in for folded work
//
// This module:
// - Describes elapsed time, tool calls, unusual outcomes and finish time
// - Toggles its round on click

import type { Component, TuiMouseEvent } from "@earendil-works/pi-tui";
import { truncateToWidth } from "@earendil-works/pi-tui";
import { formatClock, formatElapsed } from "./timing.ts";

export interface WorkSummary {
	elapsed: number | undefined;
	finishedAt: number | undefined;
	tools: number;
	failed: number;
	messages: number;
	stopped: boolean;
	recovered: boolean;
}

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? "" : "s"}`;

export function describeWork(work: WorkSummary): string {
	const verb = work.stopped ? "Stopped" : work.tools > 0 ? "Worked" : "Thought";
	const time =
		work.elapsed === undefined
			? ""
			: ` ${work.stopped ? "after" : "for"} ${formatElapsed(work.elapsed)}`;
	const parts = [verb + time];
	if (work.tools > 0) parts.push(count(work.tools, "tool"));
	if (work.failed > 0) parts.push(`${work.failed} failed`);
	if (work.messages > 0) parts.push(count(work.messages, "message"));
	if (work.recovered) parts.push("reply recovered from reasoning");
	if (work.finishedAt !== undefined) parts.push(formatClock(work.finishedAt));
	return parts.join(" · ");
}

export class FoldStrip implements Component {
	label = "";
	private readonly paint: (text: string) => string;
	private readonly onToggle: () => void;
	private lines: string[] = [];

	constructor(paint: (text: string) => string, onToggle: () => void) {
		this.paint = paint;
		this.onToggle = onToggle;
	}

	render(width: number): string[] {
		const line = truncateToWidth(` ${this.paint(this.label)}`, width);
		// The host skips copying a child whose array identity is unchanged.
		if (this.lines[1] !== line) this.lines = ["", line];
		return this.lines;
	}

	handleMouse(event: TuiMouseEvent) {
		if (event.type !== "click" || event.button !== "left" || event.y !== 1) return undefined;
		this.onToggle();
		return { handled: true };
	}

	invalidate(): void {
		this.lines = [];
	}
}
