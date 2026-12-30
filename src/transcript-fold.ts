// transcript-fold.ts
//
// Purpose: Projects Pi's chat components into a transcript with folded rounds
//
// This module:
// - Classifies chat components for the round policy
// - Replaces folded work with a strip and the final reply
// - Tracks which rounds the user opened or closed

import {
	AssistantMessageComponent,
	BashExecutionComponent,
	BranchSummaryMessageComponent,
	CompactionSummaryMessageComponent,
	CustomMessageComponent,
	SkillInvocationMessageComponent,
	ToolExecutionComponent,
	UserMessageComponent,
} from "@earendil-works/pi-coding-agent";
import { type Component, Spacer } from "@earendil-works/pi-tui";
import { describeWork, FoldStrip } from "./fold-strip.ts";
import { extractReply, type Reply } from "./reply.ts";
import { type Item, planRounds, type Round } from "./rounds.ts";
import type { StepTiming } from "./timing.ts";

type AssistantArgs = ConstructorParameters<typeof AssistantMessageComponent>;
type Message = NonNullable<AssistantArgs[0]>;

// Private in Pi's types; every read tolerates a missing field.
interface AssistantFields {
	lastMessage?: Message;
	markdownTheme?: AssistantArgs[2];
	hiddenThinkingLabel?: AssistantArgs[3];
	outputPad?: AssistantArgs[4];
	markdownTransformers?: AssistantArgs[5];
	messageId?: AssistantArgs[6];
	timestamp?: AssistantArgs[7];
}

const SUMMARY_GAP = new Spacer(1);

const fieldsOf = (component: Component) => component as unknown as AssistantFields;
const failed = (component: Component) =>
	(component as unknown as { result?: { isError?: boolean } }).result?.isError === true;

interface Host {
	timing: StepTiming;
	paint: (text: string) => string;
	requestRender: () => void;
}

export class TranscriptFold {
	private readonly host: Host;
	private openByDefault = false;
	private readonly toggled = new Set<number>();
	private readonly strips = new Map<number, FoldStrip>();
	private replies = new WeakMap<Message, Reply | null>();
	private replyViews = new WeakMap<
		Component,
		{ message: Message; pad: unknown; view: Component }
	>();
	private children: readonly Component[] = [];
	private latest: number | undefined;
	private running = false;
	private priorStep: number | undefined;

	constructor(host: Host) {
		this.host = host;
	}

	runStarted(): void {
		if (this.running) return;
		this.running = true;
		const last = this.children.findLast((child) => child instanceof AssistantMessageComponent);
		this.priorStep = last && fieldsOf(last).lastMessage?.timestamp;
	}

	runSettled(): void {
		this.running = false;
		this.host.requestRender();
	}

	setAll(open: boolean): void {
		this.openByDefault = open;
		this.toggled.clear();
		this.host.requestRender();
	}

	toggleLatest(): boolean {
		if (this.latest === undefined) return false;
		this.toggle(this.latest);
		return true;
	}

	invalidate(): void {
		this.replyViews = new WeakMap();
	}

	project(children: readonly Component[]): Component[] {
		this.children = children;
		this.latest = undefined;
		const lastStep = children.findLastIndex((child) => child instanceof AssistantMessageComponent);
		const items = children.map((child, index) => this.classify(child, index === lastStep));
		const output: Component[] = [];
		let next = 0;
		for (const round of planRounds(items)) {
			if (!round.folds) continue;
			output.push(...children.slice(next, round.start));
			output.push(...this.projectRound(children, items, round));
			next = round.end + 1;
		}
		output.push(...children.slice(next));
		return output;
	}

	private toggle(key: number): void {
		if (!this.toggled.delete(key)) this.toggled.add(key);
		this.host.requestRender();
	}

	private classify(child: Component, isLastStep: boolean): Item {
		if (child instanceof AssistantMessageComponent) {
			const message = fieldsOf(child).lastMessage;
			// A streaming message already carries a stop reason, so only the run state marks it live.
			const active = this.running && isLastStep && message?.timestamp !== this.priorStep;
			return { kind: "assistant", active, reply: !active && this.replyOf(message) !== null };
		}
		if (child instanceof ToolExecutionComponent) return { kind: "tool" };
		if (child instanceof UserMessageComponent) return { kind: "prompt" };
		if (child instanceof SkillInvocationMessageComponent) return { kind: "prompt" };
		if (child instanceof CustomMessageComponent) return { kind: "message" };
		if (
			child instanceof BashExecutionComponent ||
			child instanceof CompactionSummaryMessageComponent ||
			child instanceof BranchSummaryMessageComponent
		) {
			return { kind: "pinned" };
		}
		return { kind: "other" };
	}

	private replyOf(message: Message | undefined): Reply | null {
		if (!message) return null;
		let reply = this.replies.get(message);
		if (reply === undefined) {
			reply = extractReply(message) ?? null;
			this.replies.set(message, reply);
		}
		return reply;
	}

	private projectRound(
		children: readonly Component[],
		items: readonly Item[],
		round: Round,
	): Component[] {
		const body = children.slice(round.start, round.end + 1);
		const steps = body.filter((child) => child instanceof AssistantMessageComponent);
		const first = steps[0] && fieldsOf(steps[0]).lastMessage;
		const last = steps.at(-1);
		const lastMessage = last && fieldsOf(last).lastMessage;
		if (!first || !last || !lastMessage) return body;

		const reply = round.replyIndex === undefined ? null : this.replyOf(lastMessage);
		const tools = body.filter((child) => child instanceof ToolExecutionComponent);
		const messages = body.filter((child) => child instanceof CustomMessageComponent).length;
		if (reply?.intact && steps.length === 1 && tools.length === 0 && messages === 0) return body;

		const key = first.timestamp;
		this.latest = key;
		const open = this.openByDefault !== this.toggled.has(key);
		const end = this.host.timing.endOf(lastMessage.timestamp);
		const strip = this.stripFor(key);
		const summary = describeWork({
			elapsed: end === undefined ? undefined : end - key,
			finishedAt: end,
			tools: tools.length,
			failed: tools.filter(failed).length,
			messages,
			stopped: ["error", "aborted", "length"].includes(lastMessage.stopReason),
			recovered: reply?.recovered === true,
		});
		strip.label = `${open ? "▾" : "▸"} ${summary}`;
		if (open) return [strip, ...body];

		const pinned = body.filter((_, index) => items[round.start + index]?.kind === "pinned");
		const isSummary = (child: Component) => child instanceof CompactionSummaryMessageComponent;
		return [
			strip,
			...pinned.filter((child) => !isSummary(child)),
			...(reply ? [this.replyView(last, lastMessage, reply)] : []),
			// Pi redraws a summary at the start of the kept messages, which can be mid-round.
			...pinned.filter(isSummary).flatMap((summary) => [SUMMARY_GAP, summary]),
		];
	}

	private stripFor(key: number): FoldStrip {
		let strip = this.strips.get(key);
		if (!strip) {
			strip = new FoldStrip(this.host.paint, () => this.toggle(key));
			this.strips.set(key, strip);
		}
		return strip;
	}

	private replyView(source: Component, message: Message, reply: Reply): Component {
		if (reply.intact) return source;
		const fields = fieldsOf(source);
		const cached = this.replyViews.get(source);
		if (cached?.message === message && cached.pad === fields.outputPad) return cached.view;
		const view = new AssistantMessageComponent(
			{ ...message, content: [{ type: "text", text: reply.text }] },
			false,
			fields.markdownTheme,
			fields.hiddenThinkingLabel,
			fields.outputPad,
			fields.markdownTransformers,
			fields.messageId,
			fields.timestamp,
		);
		this.replyViews.set(source, { message, pad: fields.outputPad, view });
		return view;
	}
}
