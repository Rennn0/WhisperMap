import m from "mithril";
import { me } from "./me";

/** FNV-1a: the same id gives the same number on every device. */
const hash = (text: string): number => {
	let value = 0x811c9dc5;
	for (const char of text) value = Math.imul(value ^ char.codePointAt(0)!, 0x01000193);
	return value >>> 0;
};

export const hueOf = (id: string): number => hash(id) % 360;

/** "anonym" is what the worker calls newcomers. */
export const nameOf = (user?: { name: string }): string => user?.name.trim() || "anonym";

export const tagOf = (id: string): string => `#${id.slice(0, 6)}`;

/** A small mark drawn from an id. Names can repeat, so this is how to tell people apart. */
export const Voiceprint: m.Component<{ id: string }> = {
	view: ({ attrs: { id } }) => {
		const shape = Math.floor(hash(id) / 360);
		const bars = [0, 1, 2, 3, 4].map((i) => 4 * (1 + (Math.floor(shape / 5 ** i) % 5)));
		return m(
			"svg.voiceprint.person-colour",
			{ viewBox: "0 0 19 20", "aria-hidden": "true", style: { "--hue": hueOf(id) } },
			bars.map((height, i) =>
				m("rect", { x: i * 4, y: 10 - height / 2, width: 3, height, rx: 1.5 }),
			),
		);
	},
};

/** You: mark, name and permanent id, with renaming in place. */
export const Me: m.ClosureComponent<{ onrename?: () => void }> = () => {
	let editing = false;
	let edited = false;
	let draft = "";

	const edit = () => {
		editing = true;
		draft = me.name;
	};
	const stop = () => {
		editing = false;
		edited = true;
	};

	return {
		view: ({ attrs: { onrename } }) =>
			m(".person", [
				m(Voiceprint, { id: me.id }),
				editing
					? m(
							"form.rename",
							{
								onsubmit: (e: SubmitEvent) => {
									e.preventDefault();
									if (draft.trim()) me.name = draft.trim();
									stop();
									onrename?.();
								},
								onkeydown: (e: KeyboardEvent) => {
									if (e.key === "Escape") stop();
								},
							},
							[
								m("input", {
									"aria-label": "Your name",
									value: draft,
									maxlength: 64, // the worker's limit
									autocomplete: "off",
									oninput: (e: InputEvent) => {
										draft = (e.target as HTMLInputElement).value;
									},
									oncreate: ({ dom }) => {
										(dom as HTMLInputElement).focus();
										(dom as HTMLInputElement).select();
									},
								}),
								m("button.link", "Save"),
							],
						)
					: m("div", [
							m("b", nameOf(me)),
							m("small", [
								m("code", { title: `Your permanent ID: ${me.id}` }, tagOf(me.id)),
								m(
									"button.link",
									{
										type: "button",
										onclick: edit,
										// Editing removed the button that had focus, so give it back.
										oncreate: ({ dom }) => {
											if (edited) (dom as HTMLElement).focus();
										},
									},
									"Rename",
								),
							]),
						]),
			]),
	};
};
