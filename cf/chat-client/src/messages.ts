import m from "mithril";
import type { RoomMessage } from "../../durable-objects/src/types";
import { me } from "./me";
import { hueOf, nameOf, tagOf, Voiceprint } from "./people";
import type { Draft, Room } from "./room";

/** Messages closer together than this, from one person, share a heading. */
const GROUP_GAP = 5 * 60_000;

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });
const fullFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const startOfDay = (at: number): number => new Date(at).setHours(0, 0, 0, 0);

const dayLabel = (at: number): string => {
	const daysAgo = Math.round((startOfDay(Date.now()) - startOfDay(at)) / 86_400_000);
	if (daysAgo === 0) return "Today";
	return daysAgo === 1 ? "Yesterday" : dayFormat.format(at);
};

const textOf = (message: RoomMessage | Draft): string => {
	if ("text" in message) return message.text;
	if (message.type === "text") return message.data;
	return `This app can't show ${message.type} messages yet.`;
};

const draftNote = (draft: Draft, room: Room): string => {
	if (draft.error) return `Not sent: ${draft.error}`;
	return room.status === "open" ? "Sending…" : "Will be sent once you're connected";
};

const rows = (room: Room): m.Children => {
	const nameCounts = new Map<string, number>();
	for (const user of room.users.values())
		nameCounts.set(nameOf(user), (nameCounts.get(nameOf(user)) ?? 0) + 1);

	// Counting from today means a conversation that is all from today gets no day label.
	let previous = { userId: "", at: Date.now() };

	return [...room.messages, ...room.outbox].flatMap((message) => {
		const isDraft = "text" in message;
		const userId = isDraft ? me.id : message.userId;
		const { at, clientId } = message;
		const newDay = startOfDay(at) !== startOfDay(previous.at);
		const newGroup = newDay || userId !== previous.userId || at - previous.at > GROUP_GAP;
		previous = { userId, at };

		const name = nameOf(room.users.get(userId));
		return [
			newDay && m("li.day", { key: `day/${userId}/${clientId}` }, dayLabel(at)),
			m(
				"li.message",
				{
					// The same before and after the server confirms it, so the element stays put.
					key: `${userId}/${clientId}`,
					class: `${newGroup ? "first" : ""} ${isDraft ? "draft" : ""}`,
					title: fullFormat.format(at),
				},
				[
					newGroup && [
						m(Voiceprint, { id: userId }),
						m(".by", [
							m("b.person-colour", { style: { "--hue": hueOf(userId) } }, name),
							nameCounts.get(name)! > 1 && m("code", tagOf(userId)),
							m("time", { datetime: new Date(at).toISOString() }, timeFormat.format(at)),
						]),
					],
					m("p", { dir: "auto" }, textOf(message)),
					isDraft && m("small", { class: message.error && "error" }, draftNote(message, room)),
				],
			),
		].filter(Boolean);
	});
};

/** The conversation. Follows new messages, unless you have scrolled up to read. */
export const Messages: m.ClosureComponent<{ room: Room }> = () => {
	let box: HTMLElement;
	let atBottom = true;
	let unseen = false;
	let newest: string | undefined;
	let oldest: number | undefined;
	let fromBottom = 0;

	const toBottom = () => {
		box.scrollTop = box.scrollHeight;
	};
	// The box shrinks when the keyboard opens or the message field grows.
	const resized = new ResizeObserver(() => {
		if (atBottom) toBottom();
	});

	return {
		oncreate: ({ dom }) => {
			box = dom.querySelector<HTMLElement>(".log")!;
			resized.observe(box);
		},
		onremove: () => resized.disconnect(),

		onbeforeupdate: ({ attrs: { room } }) => {
			fromBottom = box.scrollHeight - box.scrollTop;
			const last = (room.outbox.at(-1) ?? room.messages.at(-1))?.clientId;
			if (last === newest) return;
			newest = last;
			if (room.outbox.length > 0) atBottom = true; // you just sent something
			else if (!atBottom) unseen = true;
		},
		onupdate: ({ attrs: { room } }) => {
			const first = room.messages[0]?.id;
			if (atBottom) toBottom();
			// Earlier messages were added above: stay on the one being read.
			else if (first !== oldest) box.scrollTop = box.scrollHeight - fromBottom;
			oldest = first;
		},

		view: ({ attrs: { room } }) =>
			m(".messages", [
				m(
					".log",
					{
						role: "log",
						tabindex: 0,
						"aria-label": "Messages",
						onscroll: (e: Event & { redraw?: boolean }) => {
							const now = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
							if (now === atBottom) e.redraw = false;
							atBottom = now;
							if (now) unseen = false;
						},
					},
					[
						room.hasEarlier &&
							m(
								"button.link.earlier",
								{
									type: "button",
									disabled: room.loadingEarlier,
									onclick: () => room.loadEarlier(),
								},
								"Load earlier messages",
							),
						room.status === "open" && room.messages.length + room.outbox.length === 0
							? m("p.empty", "No messages yet. Say something, or copy the link to invite someone.")
							: m("ol", rows(room)),
					],
				),
				unseen && m("button.primary.jump", { type: "button", onclick: toBottom }, "New messages"),
			]),
	};
};
