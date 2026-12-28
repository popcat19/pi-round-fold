// reply.ts
//
// Purpose: Extracts the final reply from an assistant message
//
// This module:
// - Separates leaked reasoning tags from reply text
// - Recovers a reply left inside an unclosed reasoning block

export interface MessageLike {
	content: readonly { type: string; text?: string; thinking?: string }[];
	stopReason?: string;
}

export interface Reply {
	text: string;
	/** The message holds only reply text, so its own component can be shown. */
	intact: boolean;
	/** The model never left its reasoning, so the reply was taken from there. */
	recovered: boolean;
}

const TAG = "think|thinking|thought|reasoning";
const OPENING = new RegExp(`^\\s*<(${TAG})>`, "i");
// A tag quoted in prose is followed by more text or a backtick on the same line.
const LONE_CLOSING = new RegExp(`</(?:${TAG})>[ \\t]*(?=\\n|$)`, "gi");

interface Split {
	reasoning: string;
	text: string;
	leaked: boolean;
}

export function splitLeakedReasoning(source: string): Split {
	const reasoning: string[] = [];
	let rest = source.trim();
	for (let open = OPENING.exec(rest); open; open = OPENING.exec(rest)) {
		const body = rest.slice(open[0].length);
		const close = new RegExp(`</${open[1]}>`, "i").exec(body);
		if (!close)
			return { reasoning: [...reasoning, body.trim()].join("\n\n"), text: "", leaked: true };
		reasoning.push(body.slice(0, close.index).trim());
		rest = body.slice(close.index + close[0].length).trim();
	}
	if (reasoning.length > 0) return { reasoning: reasoning.join("\n\n"), text: rest, leaked: true };
	for (const close of rest.matchAll(LONE_CLOSING)) {
		const before = rest.slice(0, close.index);
		const insideFence = (before.match(/^\s*(?:```|~~~)/gm)?.length ?? 0) % 2 === 1;
		if (insideFence) continue;
		return {
			reasoning: before.trim(),
			text: rest.slice(close.index + close[0].length).trim(),
			leaked: true,
		};
	}
	return { reasoning: "", text: rest, leaked: false };
}

export function extractReply(message: MessageLike): Reply | undefined {
	if (message.stopReason !== "stop") return undefined;
	if (message.content.some((block) => block.type === "toolCall")) return undefined;
	const join = (parts: (string | undefined)[]) =>
		parts
			.map((part) => part?.trim())
			.filter(Boolean)
			.join("\n\n");
	const thinking = join(message.content.map((block) => block.thinking));
	const visible = splitLeakedReasoning(join(message.content.map((block) => block.text)));
	if (visible.text) {
		return { text: visible.text, intact: !visible.leaked && !thinking, recovered: false };
	}
	const stuck = splitLeakedReasoning(thinking);
	const text = visible.reasoning || stuck.text || stuck.reasoning;
	return text ? { text, intact: false, recovered: true } : undefined;
}
