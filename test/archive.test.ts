// archive.test.ts
//
// Purpose: Verifies that rounds dropped by compaction return above the live chat

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	AssistantMessageComponent,
	initTheme,
	type SessionEntry,
	ToolExecutionComponent,
} from "@earendil-works/pi-coding-agent";
import { type Component, stripTerminalSequences, type TUI } from "@earendil-works/pi-tui";
import { Archive, droppedEntries } from "../src/archive.ts";

initTheme("dark");

const entry = (id: string, fields: object) =>
	({ id, parentId: null, timestamp: "2026-01-01T00:00:00.000Z", ...fields }) as SessionEntry;
const message = (id: string, fields: object) => entry(id, { type: "message", message: fields });
const user = (id: string, text: string) =>
	message(id, { role: "user", content: [{ type: "text", text }], timestamp: 1 });
const reply = (id: string, text: string, timestamp: number, extra: object[] = []) =>
	message(id, {
		role: "assistant",
		content: [{ type: "text", text }, ...extra],
		stopReason: "stop",
		timestamp,
	});
const compaction = (id: string, firstKeptEntryId: string) =>
	entry(id, { type: "compaction", summary: `summary ${id}`, firstKeptEntryId, tokensBefore: 9 });

const history = [
	user("u1", "first prompt"),
	reply("a1", "first step", 10, [{ type: "toolCall", id: "c1", name: "probe", arguments: {} }]),
	message("t1", {
		role: "toolResult",
		toolCallId: "c1",
		toolName: "probe",
		content: [{ type: "text", text: "tool output" }],
		isError: false,
		timestamp: 11,
	}),
	user("u2", "second prompt"),
	reply("a2", "second reply", 20),
];

function setup(branch: SessionEntry[]) {
	const state = { branch, leaf: "one", expanded: false };
	const archive = new Archive({
		getLeafId: () => state.leaf,
		getBranch: () => state.branch,
		getToolsExpanded: () => state.expanded,
		cwd: "/tmp",
		tui: { requestRender: () => {} } as unknown as TUI,
	});
	const show = (live: Component[] = []) =>
		archive
			.before(live)
			.flatMap((component) => component.render(80))
			.map(stripTerminalSequences)
			.join("\n");
	return { archive, state, show };
}

const live = (timestamp: number) =>
	new AssistantMessageComponent({ role: "assistant", content: [], timestamp } as never);

test("selects entries before the kept range of the latest compaction", () => {
	const ids = (branch: SessionEntry[]) => droppedEntries(branch).map(({ id }) => id);
	assert.deepEqual(ids(history), []);
	assert.deepEqual(ids([...history, compaction("c", "u2")]), ["u1", "a1", "t1"]);
	assert.deepEqual(ids([...history, compaction("c", "gone")]), ["u1", "a1", "t1", "u2", "a2"]);
	const twice = [...history, compaction("c", "u2"), user("u3", "x"), compaction("d", "u3")];
	assert.deepEqual(ids(twice), ["u1", "a1", "t1", "u2", "a2", "c"]);
});

test("rebuilds prompts, replies, tool results and earlier summaries", () => {
	const { show } = setup([
		...history,
		compaction("c", "u2"),
		user("u3", "x"),
		compaction("d", "u3"),
	]);
	assert.match(
		show(),
		/first prompt[\s\S]*first step[\s\S]*tool output[\s\S]*second reply[\s\S]*Compacted from/,
	);
});

test("waits until Pi clears the compacted messages from the chat", () => {
	const { state, show } = setup(history);
	assert.equal(show([live(10), live(20)]), "");
	state.branch = [...history, compaction("c", "u2")];
	state.leaf = "two";
	assert.equal(show([live(10), live(20)]), "");
	assert.match(show([live(20)]), /first prompt/);
});

test("reuses components and drops them on a branch without compaction", () => {
	const { archive, state, show } = setup([...history, compaction("c", "u2")]);
	assert.equal(archive.before([]), archive.before([]));
	state.branch = history;
	state.leaf = "two";
	assert.equal(show(), "");
});

test("follows tool expansion and learns extension renderers from the chat", () => {
	const { archive, state } = setup([...history, compaction("c", "u2")]);
	const definition = { renderCall: () => ({ render: () => ["custom call"], invalidate() {} }) };
	const tui = { requestRender: () => {} } as unknown as TUI;
	const tool = new ToolExecutionComponent("probe", "x", {}, {}, definition as never, tui, "/tmp");
	const find = () =>
		archive.before([tool]).find((component) => component instanceof ToolExecutionComponent);
	assert.match(find()?.render(80).join("\n") ?? "", /custom call/);
	state.expanded = true;
	assert.equal((find() as unknown as { expanded: boolean }).expanded, true);
});
