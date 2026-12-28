import m from "mithril";
import { focusOnDesktop } from "./focus";
import { me } from "./me";
import { Messages } from "./messages";
import { Me, nameOf, tagOf, Voiceprint } from "./people";
import { Room } from "./room";
import { rememberRoom } from "./rooms";

/** The worker refuses longer messages (durable-objects/src/types.ts). */
const MAX_TEXT = 4000;

const STATUS = {
	connecting: "Connecting…",
	open: "",
	retrying: "Not connected. Retrying…",
};

const Composer: m.ClosureComponent<{ room: Room }> = () => {
	let text = "";

	return {
		view: ({ attrs: { room } }) => {
			const excess = text.trim().length - MAX_TEXT;
			const send = (e: Event) => {
				e.preventDefault();
				// Read the text now. Typing can be ahead of the redraw that made this handler.
				const message = text.trim();
				if (!message || message.length > MAX_TEXT) return;
				room.send(message);
				text = "";
			};
			return m("form.composer", { onsubmit: send }, [
				m("textarea", {
					rows: 1,
					"aria-label": "Message",
					placeholder: "Message",
					value: text,
					oninput: (e: InputEvent) => {
						text = (e.target as HTMLTextAreaElement).value;
					},
					onkeydown: (e: KeyboardEvent) => {
						if (e.key === "Enter" && !e.shiftKey && !e.isComposing) send(e);
					},
					oncreate: focusOnDesktop,
					onupdate: ({ dom }) => {
						const field = dom as HTMLTextAreaElement;
						const borders = field.offsetHeight - field.clientHeight;
						field.style.height = "auto";
						field.style.height = `${field.scrollHeight + borders}px`;
					},
				}),
				m("button.primary", { disabled: !text.trim() || excess > 0 }, "Send"),
				excess > 0 &&
					m("p.error", { role: "alert" }, `Too long by ${excess.toLocaleString()} characters.`),
			]);
		},
	};
};

const People: m.Component<{ room: Room }> = {
	view: ({ attrs: { room } }) => {
		const others = [...room.users.values()]
			.filter((user) => user.active && user.id !== me.id)
			.toSorted((a, b) => nameOf(a).localeCompare(nameOf(b)) || a.id.localeCompare(b.id));
		return m("aside.people", { class: room.status === "open" ? "" : "stale" }, [
			m("h2", ["Online ", room.status === "open" && m("span", others.length + 1)]),
			m(Me, { onrename: () => room.syncName() }),
			m(
				"ul",
				others.map((user) =>
					m("li.person", { key: user.id }, [
						m(Voiceprint, { id: user.id }),
						m("div", [m("b", nameOf(user)), m("small", m("code", tagOf(user.id)))]),
					]),
				),
			),
		]);
	},
};

export const RoomPage: m.ClosureComponent<{ name: string }> = ({ attrs: { name } }) => {
	const room = new Room(name, m.redraw);
	const leaving = new AbortController();
	let copied = false;

	const copyLink = async () => {
		try {
			await navigator.clipboard.writeText(location.href);
			copied = true;
			setTimeout(() => {
				copied = false;
				m.redraw();
			}, 2000);
		} catch {
			// No clipboard access, for example on a plain http address.
			prompt("Copy this link to invite someone:", location.href);
		}
	};

	return {
		oncreate: () => {
			document.title = name;
			rememberRoom(name);
			const { signal } = leaving;
			addEventListener("online", () => room.wake(), { signal });
			addEventListener("offline", () => room.lost(), { signal });
			document.addEventListener("visibilitychange", () => document.hidden || room.wake(), {
				signal,
			});
			// You renamed yourself in another tab.
			addEventListener(
				"storage",
				() => {
					room.syncName();
					m.redraw();
				},
				{ signal },
			);
		},
		onremove: () => {
			leaving.abort();
			room.close();
		},
		view: () =>
			m("main.room", [
				m("header", [
					m(m.route.Link, { href: "/", class: "link" }, "Rooms"),
					m("h1", name),
					m("span.status", { role: "status" }, STATUS[room.status]),
					m("button.link", { type: "button", onclick: copyLink }, copied ? "Copied" : "Copy link"),
				]),
				m(People, { room }),
				m(Messages, { room }),
				m(Composer, { room }),
			]),
	};
};
