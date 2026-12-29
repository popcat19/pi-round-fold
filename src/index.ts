// index.ts
//
// Purpose: Connects the folded transcript to Pi's session events and controls
//
// This module:
// - Mounts the view for each interactive session and restores Pi's own on exit
// - Registers the /round-fold command and its shortcut

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { Archive } from "./archive.ts";
import { mountProjection } from "./document-slot.ts";
import { StepTiming } from "./timing.ts";
import { TranscriptFold } from "./transcript-fold.ts";

const NAME = "round-fold";
const ACTIONS = ["toggle", "expand", "collapse"];

function captureTui(ctx: ExtensionContext): TUI | undefined {
	let captured: TUI | undefined;
	// Widget factories are the only public place that hands out the component tree.
	ctx.ui.setWidget(NAME, (tui) => {
		captured = tui;
		return { render: () => [], invalidate: () => {} };
	});
	ctx.ui.setWidget(NAME, undefined);
	return captured;
}

export default function roundFold(pi: ExtensionAPI): void {
	let fold: TranscriptFold | undefined;
	let restore: (() => void) | undefined;

	const unmount = () => {
		restore?.();
		restore = undefined;
		fold = undefined;
	};

	pi.on("session_start", (_event, ctx) => {
		unmount();
		if (ctx.mode !== "tui") return;
		const tui = captureTui(ctx);
		const view = new TranscriptFold({
			timing: new StepTiming(ctx.sessionManager),
			paint: (text) => ctx.ui.theme.fg("muted", text),
			requestRender: () => tui?.requestRender(),
		});
		const archive =
			tui &&
			new Archive({
				getLeafId: () => ctx.sessionManager.getLeafId(),
				getBranch: () => ctx.sessionManager.getBranch(),
				getToolsExpanded: () => ctx.ui.getToolsExpanded(),
				cwd: ctx.cwd,
				tui,
			});
		restore = mountProjection(
			tui,
			(children) => view.project([...(archive?.before(children) ?? []), ...children]),
			() => {
				archive?.invalidate();
				view.invalidate();
			},
		);
		if (!restore) {
			ctx.ui.notify("round-fold: unsupported Pi layout, rounds stay unfolded", "warning");
			return;
		}
		fold = view;
		tui?.requestRender();
	});
	pi.on("agent_start", () => fold?.runStarted());
	pi.on("agent_settled", () => fold?.runSettled());
	pi.on("session_shutdown", unmount);

	const toggle = (ctx: ExtensionContext) => {
		if (!fold?.toggleLatest()) ctx.ui.notify("round-fold: no finished round to toggle", "info");
	};

	pi.registerShortcut("alt+w", { description: "Open or fold the latest round", handler: toggle });
	pi.registerCommand(NAME, {
		description: "Toggle the latest round, or expand or collapse all",
		getArgumentCompletions: (prefix) => {
			// Suggesting a finished word would make Enter accept the menu instead of running it.
			const matches = ACTIONS.filter((action) => action.startsWith(prefix) && action !== prefix);
			return matches.length > 0 ? matches.map((value) => ({ value, label: value })) : null;
		},
		handler: async (args, ctx) => {
			const action = args.trim() || "toggle";
			if (action === "toggle") toggle(ctx);
			else if (action === "expand" || action === "collapse") fold?.setAll(action === "expand");
			else ctx.ui.notify(`round-fold: use ${ACTIONS.join(", ")}`, "warning");
		},
	});
}
