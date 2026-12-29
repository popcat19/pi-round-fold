// archive.ts
//
// Purpose: Rebuilds the chat components that compaction removed from the transcript
//
// This module:
// - Finds session entries that precede the latest compaction boundary
// - Creates Pi's own components for them
// - Copies display settings and extension renderers from the live chat

import {
	AssistantMessageComponent,
	BashExecutionComponent,
	BranchSummaryMessageComponent,
	CompactionSummaryMessageComponent,
	CustomMessageComponent,
	createBashToolDefinition,
	createEditToolDefinition,
	createFindToolDefinition,
	createGrepToolDefinition,
	createLsToolDefinition,
	createReadToolDefinition,
	createWriteToolDefinition,
	parseSkillBlock,
	type SessionEntry,
	SkillInvocationMessageComponent,
	ToolExecutionComponent,
	UserMessageComponent,
} from "@earendil-works/pi-coding-agent";
import { type Component, Spacer, type TUI } from "@earendil-works/pi-tui";

type AssistantArgs = ConstructorParameters<typeof AssistantMessageComponent>;
type ToolArgs = ConstructorParameters<typeof ToolExecutionComponent>;
type CustomArgs = ConstructorParameters<typeof CustomMessageComponent>;

export interface ArchiveSource {
	getLeafId(): string | null;
	getBranch(): SessionEntry[];
	getToolsExpanded(): boolean;
	cwd: string;
	tui: TUI;
}

// Private in Pi's types; every read tolerates a missing field.
interface LiveFields {
	lastMessage?: { timestamp?: number };
	hideThinkingBlock?: boolean;
	markdownTheme?: AssistantArgs[2];
	hiddenThinkingLabel?: string;
	outputPad?: number;
	markdownTransformers?: AssistantArgs[5];
	toolName?: string;
	toolDefinition?: ToolArgs[4];
	showImages?: boolean;
	imageWidthCells?: number;
	message?: { customType?: string };
	customRenderer?: CustomArgs[1];
}

type Settable = Component & {
	setExpanded?(expanded: boolean): void;
	setOutputPad?(padding: number): void;
	setHideThinkingBlock?(hide: boolean): void;
};

/** Entries on the branch that compaction dropped, oldest first. */
export function droppedEntries(branch: readonly SessionEntry[]): readonly SessionEntry[] {
	const boundary = branch.findLastIndex((entry) => entry.type === "compaction");
	const compaction = branch[boundary];
	if (compaction?.type !== "compaction") return [];
	const kept = branch.findIndex((entry) => entry.id === compaction.firstKeptEntryId);
	return branch.slice(0, kept === -1 ? boundary : Math.min(kept, boundary));
}

export class Archive {
	private readonly source: ArchiveSource;
	private readonly tools: Map<string, ToolArgs[4]>;
	private readonly renderers = new Map<string, CustomArgs[1]>();
	private step: LiveFields | undefined;
	private tool: LiveFields = {};
	private leaf: string | null | undefined;
	private pending: readonly SessionEntry[] | undefined;
	private shownKey = "";
	private shown: Component[] = [];
	private expanded = false;

	constructor(source: ArchiveSource) {
		this.source = source;
		const { cwd } = source;
		const definitions = [
			createBashToolDefinition(cwd),
			createEditToolDefinition(cwd),
			createFindToolDefinition(cwd),
			createGrepToolDefinition(cwd),
			createLsToolDefinition(cwd),
			createReadToolDefinition(cwd),
			createWriteToolDefinition(cwd),
		] as { name: string }[];
		this.tools = new Map(definitions.map((tool) => [tool.name, tool as ToolArgs[4]]));
	}

	/** The removed components that belong above the live chat. */
	before(live: readonly Component[]): readonly Component[] {
		this.learn(live);
		const leaf = this.source.getLeafId();
		if (leaf !== this.leaf) {
			this.leaf = leaf;
			this.pending = droppedEntries(this.source.getBranch());
		}
		if (this.pending && !this.stillShown(this.pending, live)) {
			const key = `${this.pending[0]?.id}:${this.pending.at(-1)?.id}`;
			if (key !== this.shownKey) {
				this.shown = this.build(this.pending);
				this.shownKey = key;
			}
			this.pending = undefined;
		}
		this.syncExpanded();
		return this.shown;
	}

	invalidate(): void {
		for (const component of this.shown) component.invalidate();
	}

	// Pi saves the compaction before it clears the chat, so both hold the same messages briefly.
	private stillShown(entries: readonly SessionEntry[], live: readonly Component[]): boolean {
		const first = live.find((child) => child instanceof AssistantMessageComponent);
		const timestamp = first && (first as unknown as LiveFields).lastMessage?.timestamp;
		return (
			timestamp !== undefined &&
			entries.some(
				(entry) =>
					entry.type === "message" &&
					entry.message.role === "assistant" &&
					entry.message.timestamp === timestamp,
			)
		);
	}

	private learn(live: readonly Component[]): void {
		let step: LiveFields | undefined;
		for (const child of live) {
			const fields = child as unknown as LiveFields;
			if (child instanceof AssistantMessageComponent) step = fields;
			else if (child instanceof ToolExecutionComponent) {
				this.tool = fields;
				if (fields.toolName && fields.toolDefinition) {
					this.tools.set(fields.toolName, fields.toolDefinition);
				}
			} else if (child instanceof CustomMessageComponent) {
				const type = fields.message?.customType;
				if (type && fields.customRenderer) this.renderers.set(type, fields.customRenderer);
			}
		}
		if (!step) return;
		const { hideThinkingBlock, outputPad } = step;
		for (const component of this.shown as Settable[]) {
			if (hideThinkingBlock !== undefined && hideThinkingBlock !== this.step?.hideThinkingBlock) {
				component.setHideThinkingBlock?.(hideThinkingBlock);
			}
			if (outputPad !== undefined && outputPad !== this.step?.outputPad) {
				component.setOutputPad?.(outputPad);
			}
		}
		const { markdownTheme, hiddenThinkingLabel, markdownTransformers } = step;
		// A copy, because the live component changes in place and hides the difference.
		this.step = {
			hideThinkingBlock,
			outputPad,
			markdownTheme,
			hiddenThinkingLabel,
			markdownTransformers,
		};
	}

	private syncExpanded(): void {
		const expanded = this.source.getToolsExpanded();
		if (expanded === this.expanded) return;
		this.expanded = expanded;
		for (const component of this.shown as Settable[]) component.setExpanded?.(expanded);
	}

	private build(entries: readonly SessionEntry[]): Component[] {
		const output: Component[] = [];
		const waiting = new Map<string, ToolExecutionComponent>();
		for (const entry of entries) this.append(entry, output, waiting);
		this.expanded = this.source.getToolsExpanded();
		for (const component of output as Settable[]) component.setExpanded?.(this.expanded);
		return output;
	}

	private append(
		entry: SessionEntry,
		output: Component[],
		waiting: Map<string, ToolExecutionComponent>,
	): void {
		const { markdownTheme, outputPad, markdownTransformers } = this.step ?? {};
		const markdown = [
			markdownTheme,
			outputPad,
			markdownTransformers,
			entry.id,
			entry.timestamp,
		] as const;
		const timestamp = Date.parse(entry.timestamp);

		if (entry.type === "compaction") {
			const { summary, tokensBefore } = entry;
			const message = { role: "compactionSummary", summary, tokensBefore, timestamp } as const;
			output.push(new Spacer(1), new CompactionSummaryMessageComponent(message, ...markdown));
			return;
		}
		if (entry.type === "branch_summary") {
			const { summary, fromId } = entry;
			const message = { role: "branchSummary", summary, fromId, timestamp } as const;
			output.push(new Spacer(1), new BranchSummaryMessageComponent(message, ...markdown));
			return;
		}
		if (entry.type === "custom_message") {
			if (!entry.display) return;
			const { customType, content, display, details } = entry;
			const message = { role: "custom", customType, content, display, details, timestamp } as const;
			const renderer = this.renderers.get(customType);
			output.push(new CustomMessageComponent(message, renderer, ...markdown));
			return;
		}
		if (entry.type !== "message") return;

		const { message } = entry;
		if (message.role === "user") {
			const text =
				typeof message.content === "string"
					? message.content
					: (message.content ?? [])
							.map((block) => (block.type === "text" ? block.text : ""))
							.join("");
			if (!text) return;
			const skill = parseSkillBlock(text);
			if (skill)
				output.push(new Spacer(1), new SkillInvocationMessageComponent(skill, ...markdown));
			const prompt = skill ? skill.userMessage : text;
			if (prompt) output.push(new Spacer(1), new UserMessageComponent(prompt, ...markdown));
		} else if (message.role === "assistant") {
			this.appendStep(entry.id, entry.timestamp, message, output, waiting);
		} else if (message.role === "toolResult") {
			waiting.get(message.toolCallId)?.updateResult(message);
			waiting.delete(message.toolCallId);
		} else if (message.role === "bashExecution") {
			const { command, excludeFromContext, exitCode, cancelled, truncated } = message;
			const component = new BashExecutionComponent(
				command,
				this.source.tui,
				excludeFromContext,
				outputPad,
			);
			if (message.output) component.appendOutput(message.output);
			type Truncation = Parameters<BashExecutionComponent["setComplete"]>[2];
			const truncation = truncated ? ({ truncated: true } as Truncation) : undefined;
			component.setComplete(exitCode, cancelled, truncation, message.fullOutputPath);
			output.push(component);
		}
	}

	private appendStep(
		id: string,
		timestamp: string,
		message: NonNullable<AssistantArgs[0]>,
		output: Component[],
		waiting: Map<string, ToolExecutionComponent>,
	): void {
		const { hideThinkingBlock, markdownTheme, hiddenThinkingLabel, outputPad } = this.step ?? {};
		const content = message.content ?? [];
		output.push(
			new AssistantMessageComponent(
				{ ...message, content },
				hideThinkingBlock,
				markdownTheme,
				hiddenThinkingLabel,
				outputPad,
				this.step?.markdownTransformers,
				id,
				timestamp,
			),
		);
		const { showImages, imageWidthCells } = this.tool;
		const failed = message.stopReason === "aborted" || message.stopReason === "error";
		for (const block of content) {
			if (block.type !== "toolCall") continue;
			const component = new ToolExecutionComponent(
				block.name,
				block.id,
				block.arguments,
				{ showImages, imageWidthCells, outputPad },
				this.tools.get(block.name),
				this.source.tui,
				this.source.cwd,
			);
			output.push(component);
			if (failed) {
				const text = message.errorMessage || "Operation aborted";
				component.updateResult({ content: [{ type: "text", text }], isError: true });
			} else waiting.set(block.id, component);
		}
	}
}
