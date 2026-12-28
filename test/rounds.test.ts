// rounds.test.ts
//
// Purpose: Verifies round boundaries and the fold policy

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Item, planRounds } from "../src/rounds.ts";

const KINDS: Record<string, Item> = {
	p: { kind: "prompt" },
	a: { kind: "assistant" },
	R: { kind: "assistant", reply: true },
	L: { kind: "assistant", active: true },
	t: { kind: "tool" },
	m: { kind: "message" },
	o: { kind: "other" },
};

const plan = (source: string) =>
	planRounds(
		[...source].map((key) => {
			const item = KINDS[key];
			assert.ok(item, `unknown item ${key}`);
			return item;
		}),
	).map((round) => `${round.start}-${round.end}${round.folds ? " fold" : ""}`);

for (const [name, source, expected] of [
	["folds a finished round", "patatR", ["1-5 fold"]],
	["keeps the running round open", "patLt", ["1-4"]],
	["keeps the earlier round folded while the next runs", "patRpatL", ["1-3 fold", "5-7"]],
	["keeps a failed round open", "pata", ["1-3"]],
	["keeps a failed round open while the next runs", "patapL", ["1-3", "5-5"]],
	["folds a failed round once a later round finishes", "patapR", ["1-3 fold", "5-5 fold"]],
	["folds work before a steering prompt", "patpatR", ["1-2 fold", "4-6 fold"]],
	["leaves notices after the reply outside", "patRoopR", ["1-3 fold", "7-7 fold"]],
	["starts a new round when a message wakes the agent", "patRomatR", ["1-3 fold", "5-8 fold"]],
	["leaves a message without later work visible", "patRmpR", ["1-3 fold", "6-6 fold"]],
	["includes messages injected with the prompt", "pmatR", ["1-4 fold"]],
	["handles history that starts mid-round", "tatRpR", ["0-3 fold", "5-5 fold"]],
	["ignores a prompt without work", "p", []],
] as const) {
	test(name, () => assert.deepEqual(plan(source), expected));
}
