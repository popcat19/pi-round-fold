// document-slot.ts
//
// Purpose: Finds the transcript in Pi's component tree and mounts a view over it
//
// This module:
// - Locates the header, resources and chat container triple
// - Replaces the chat container with a projected copy and restores it

import { type Component, Container } from "@earendil-works/pi-tui";

type Node = {
	children?: unknown;
	child?: unknown;
	layoutRoot?: unknown;
	entries?: unknown;
	component?: unknown;
};

const isPlain = (value: unknown): value is Container =>
	value instanceof Container && value.constructor === Container;

function findDocument(root: unknown): Container | undefined {
	const queue: unknown[] = [root];
	const seen = new Set<unknown>();
	for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
		if (typeof node !== "object" || node === null || seen.has(node)) continue;
		seen.add(node);
		// Pi has no API for the transcript; the document is its only container of three containers.
		if (isPlain(node) && node.children.length === 3 && node.children.every(isPlain)) return node;
		const { children, child, layoutRoot, entries, component } = node as Node;
		for (const list of [children, entries]) if (Array.isArray(list)) queue.push(...list);
		queue.push(...[child, layoutRoot, component].filter((next) => next !== undefined));
	}
	return undefined;
}

export type Projection = (children: readonly Component[]) => Component[];

/** Returns the restore function, or undefined when Pi's layout is not recognized. */
export function mountProjection(
	root: unknown,
	project: Projection,
	onInvalidate: () => void,
): (() => void) | undefined {
	const document = findDocument(root);
	const chat = document?.children[2];
	if (!document || !(chat instanceof Container)) return undefined;

	const view = new Container();
	const none: string[] = [];
	// Rendered before the view in the same pass, so the view always lays out current children.
	const projector: Component = {
		render: () => {
			view.children = project(chat.children);
			return none;
		},
		invalidate: () => {
			onInvalidate();
			chat.invalidate();
		},
	};
	document.children.splice(2, 1, projector, view);
	return () => {
		const index = document.children.indexOf(projector);
		if (index !== -1) document.children.splice(index, 2, chat);
	};
}
