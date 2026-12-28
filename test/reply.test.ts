// reply.test.ts
//
// Purpose: Verifies reply extraction across clean, leaked and stuck reasoning

import assert from "node:assert/strict";
import { test } from "node:test";
import { extractReply } from "../src/reply.ts";

const text = (value: string) => ({ type: "text", text: value });
const thinking = (value: string) => ({ type: "thinking", thinking: value });
const reply = (...content: { type: string }[]) => extractReply({ content, stopReason: "stop" });

test("keeps a plain reply intact", () => {
	assert.deepEqual(reply(text("answer")), { text: "answer", intact: true, recovered: false });
});

test("separates a reply from its thinking block", () => {
	assert.deepEqual(reply(thinking("hmm"), text("answer")), {
		text: "answer",
		intact: false,
		recovered: false,
	});
});

for (const [name, source] of [
	["paired tags", "<think>plan</think>\n\nanswer"],
	["repeated tags", "<think>a</think><think>b</think>answer"],
	["a missing opening tag", "plan\n</think>\n\nanswer"],
	["another tag name", "<reasoning>plan</reasoning>answer"],
] as const) {
	test(`drops leaked reasoning with ${name}`, () => {
		assert.deepEqual(reply(text(source)), { text: "answer", intact: false, recovered: false });
	});
}

for (const [name, block] of [
	["a thinking block", thinking("the answer is 4")],
	["an unclosed text tag", text("<think>the answer is 4")],
	["a trailing closing tag", text("the answer is 4</think>")],
	["a thinking block holding the closing tag", thinking("plan\n</think>\nthe answer is 4")],
] as const) {
	test(`recovers a reply stuck in ${name}`, () => {
		assert.deepEqual(reply(block), { text: "the answer is 4", intact: false, recovered: true });
	});
}

for (const source of [
	"Models emit `</think>` before a reply.",
	"The </think> tag closes reasoning.",
	"Example:\n```\nplan\n</think>\nanswer\n```\nDone.",
	"Use <think> to open it.",
]) {
	test(`leaves quoted tags alone: ${JSON.stringify(source)}`, () => {
		assert.equal(reply(text(source))?.intact, true);
	});
}

test("reports no reply for tool calls, failures and empty messages", () => {
	assert.equal(reply(text("checking"), { type: "toolCall" }), undefined);
	assert.equal(reply(text("  ")), undefined);
	assert.equal(extractReply({ content: [text("partial")], stopReason: "aborted" }), undefined);
	assert.equal(extractReply({ content: [thinking("cut off")], stopReason: "length" }), undefined);
});
