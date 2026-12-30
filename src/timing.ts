// timing.ts
//
// Purpose: Looks up when each assistant step ended in the session record
//
// This module:
// - Maps assistant message timestamps to the end of their tool calls
// - Formats elapsed and clock time

export interface SessionSource {
	getLeafId(): string | null;
	getBranch(): readonly {
		type: string;
		timestamp: string;
		message?: { role: string; timestamp?: number };
	}[];
}

export class StepTiming {
	private readonly session: SessionSource;
	private leaf: string | null | undefined;
	private ends = new Map<number, number>();

	constructor(session: SessionSource) {
		this.session = session;
	}

	endOf(timestamp: number): number | undefined {
		const leaf = this.session.getLeafId();
		if (leaf !== this.leaf) {
			this.leaf = leaf;
			this.index();
		}
		return this.ends.get(timestamp);
	}

	private index(): void {
		this.ends = new Map();
		let step: number | undefined;
		for (const entry of this.session.getBranch()) {
			if (entry.type !== "message" || !entry.message) continue;
			const { role, timestamp } = entry.message;
			if (role === "assistant") step = timestamp;
			else if (role !== "toolResult") step = undefined;
			const end = Date.parse(entry.timestamp);
			if (step !== undefined && Number.isFinite(end)) this.ends.set(step, end);
		}
	}
}

export function formatClock(time: number, now = Date.now()): string {
	const date = new Date(time);
	const clock = [date.getHours(), date.getMinutes()]
		.map((part) => String(part).padStart(2, "0"))
		.join(":");
	if (date.toDateString() === new Date(now).toDateString()) return clock;
	return `${date.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${clock}`;
}

export function formatElapsed(milliseconds: number): string {
	const total = Math.max(0, Math.round(milliseconds / 1000));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = total % 60;
	if (hours > 0) return `${hours}h ${minutes}m`;
	return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}
