// transcript-fold.test.ts
//
// Purpose: Verifies folding and restoration with Pi's own chat components

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	AssistantMessageComponent,
	CompactionSummaryMessageComponent,
	initTheme,
	ToolExecutionComponent,
	UserMessageComponent,
} from "@earendil-works/pi-coding-agent";
import { Container, stripTerminalSequences, type TUI } from "@earendil-works/pi-tui";
import { mountProjection } from "../src/document-slot.ts";
import { formatClock, formatElapsed, StepTiming } from "../src/timing.ts";
import { TranscriptFold } from "../src/transcript-fold.ts";

initTheme("dark");

type Message = NonNullable<ConstructorParameters<typeof AssistantMessageComponent>[0]>;

const assistant = (timestamp: number, content: object[], stopReason = "stop") =>
	new AssistantMessageComponent({
		role: "assistant",
		content,
		stopReason,
		timestamp,
	} as unknown as Message);

const text = (value: string) => ({ type: "text", text: value });
const thinking = (value: string) => ({ type: "thinking", thinking: value });

function tool(output: string, isError = false) {
	const ui = { requestRender: () => {} } as unknown as TUI;
	const component = new ToolExecutionComponent("probe", "id", {}, undefined, undefined, ui, "/tmp");
	component.updateResult({ content: [{ type: "text", text: output }], isError });
	return component;
}

function setup() {
	const chat = new Container();
	const document = new Container();
	document.children = [new Container(), new Container(), chat];
	const session = {
		getLeafId: () => "leaf",
		getBranch: () => [
			{
				type: "message",
				timestamp: new Date(66_000).toISOString(),
				message: { role: "assistant", timestamp: 2_000 },
			},
		],
	};
	const fold = new TranscriptFold({
		timing: new StepTiming(session),
		paint: (value) => value,
		requestRender: () => {},
	});
	const restore = mountProjection(
		{ children: [document] },
		(children) => fold.project(children),
		() => fold.invalidate(),
	);
	assert.ok(restore);
	const screen = () => document.render(80).map(stripTerminalSequences).join("\n");
	return { chat, document, fold, restore, screen };
}

function addRound(chat: Container) {
	chat.addChild(new UserMessageComponent("the prompt"));
	chat.addChild(
		assistant(
			1_000,
			[text("commentary"), { type: "toolCall", id: "id", name: "probe" }],
			"toolUse",
		),
	);
	chat.addChild(tool("tool output", true));
	chat.addChild(assistant(2_000, [thinking("final thoughts"), text("the reply")]));
}

test("folds a finished round to prompt, strip and reply", () => {
	const { chat, screen } = setup();
	addRound(chat);
	const output = screen();
	assert.match(
		output,
		/the prompt[\s\S]*▸ Worked for 1m 5s · 1 tool · 1 failed · \w+ \d+ \d\d:\d\d\s[\s\S]*the reply/,
	);
	assert.doesNotMatch(output, /commentary|tool output|final thoughts/);
});

test("shows everything while running, then folds on settle", () => {
	const { chat, fold, screen } = setup();
	fold.runStarted();
	addRound(chat);
	assert.match(screen(), /commentary[\s\S]*tool output[\s\S]*final thoughts[\s\S]*the reply/);
	assert.doesNotMatch(screen(), /Worked/);
	fold.runSettled();
	assert.doesNotMatch(screen(), /commentary/);
});

test("keeps the previous round folded when the next run starts", () => {
	const { chat, fold, screen } = setup();
	addRound(chat);
	screen();
	fold.runStarted();
	assert.doesNotMatch(screen(), /commentary/);
});

test("reopens by click, shortcut and command", () => {
	const { chat, document, fold, screen } = setup();
	addRound(chat);
	const y = screen()
		.split("\n")
		.findIndex((line) => line.includes("▸"));
	const height = document.render(80).length;
	document.handleMouse({ type: "click", button: "left", x: 2, y, width: 80, height } as never);
	assert.match(screen(), /▾ Worked[\s\S]*commentary[\s\S]*final thoughts/);
	assert.equal(fold.toggleLatest(), true);
	assert.doesNotMatch(screen(), /commentary/);
	fold.setAll(true);
	assert.match(screen(), /commentary/);
	fold.setAll(false);
	assert.doesNotMatch(screen(), /commentary/);
});

test("shows a reply that never left reasoning", () => {
	const { chat, screen } = setup();
	chat.addChild(new UserMessageComponent("the prompt"));
	chat.addChild(assistant(2_000, [thinking("the answer is 4")]));
	assert.match(screen(), /▸ Thought for 1m 4s · reply recovered from reasoning[\s\S]*answer is 4/);
});

test("places a summary that splits a round below the reply", () => {
	const { chat, screen } = setup();
	addRound(chat);
	const summary = {
		role: "compactionSummary",
		summary: "s",
		tokensBefore: 9,
		timestamp: 1,
	} as const;
	chat.children.splice(2, 0, new CompactionSummaryMessageComponent(summary));
	assert.match(screen(), /▸ Worked[\s\S]*the reply[\s\S]*\[compaction\]/);
});

test("adds no strip to a reply without work", () => {
	const { chat, screen } = setup();
	chat.addChild(new UserMessageComponent("the prompt"));
	chat.addChild(assistant(2_000, [text("the reply")]));
	assert.doesNotMatch(screen(), /▸/);
});

test("reuses rendered lines and restores Pi's container", () => {
	const { chat, document, restore, screen } = setup();
	addRound(chat);
	assert.equal(document.render(80), document.render(80));
	restore();
	assert.equal(document.children[2], chat);
	assert.equal(document.children.length, 3);
	assert.match(screen(), /commentary/);
});

test("declines an unknown layout", () => {
	const mounted = mountProjection(
		{ children: [new Container()] },
		() => [],
		() => {},
	);
	assert.equal(mounted, undefined);
});

test("formats the finish time, with a date for other days", () => {
	const time = new Date(2026, 11, 29, 9, 5).getTime();
	const nextDay = new Date(2026, 11, 30, 0, 1).getTime();
	assert.equal(formatClock(time, time), "09:05");
	assert.equal(formatClock(time, nextDay), "Dec 29 09:05");
});

test("formats elapsed time", () => {
	assert.deepEqual([400, 59_600, 3_700_000].map(formatElapsed), ["0s", "1m 0s", "1h 1m"]);
});
