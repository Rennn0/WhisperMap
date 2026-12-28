import m from "mithril";
import { focusOnDesktop } from "./focus";
import { Me } from "./people";
import { forgetRoom, isRoomName, randomRoomName, savedRooms } from "./rooms";

const enter = (name: string) => m.route.set("/room/:name", { name });

/** Where you name yourself and pick a room. */
export const Lobby: m.ClosureComponent = () => {
	let name = "";
	let error = "";

	// The worker creates a room the first time someone enters it, so this both joins and creates.
	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		const room = name.trim().replace(/\s+/g, "-");
		if (isRoomName(room)) enter(room);
		else if (!room) error = "Type a room name first.";
		else error = "Use only a–z, 0–9, hyphens and underscores, up to 64 characters.";
	};

	return {
		oncreate: () => {
			document.title = "Rooms";
		},
		view: () => {
			const rooms = savedRooms();
			return m("main.lobby", [
				m(Me),
				m("form", { onsubmit: submit }, [
					m("label", { for: "room" }, "Room name"),
					m(".field", [
						m("input#room", {
							value: name,
							autocapitalize: "none",
							autocomplete: "off",
							spellcheck: false,
							"aria-invalid": String(Boolean(error)),
							oncreate: focusOnDesktop,
							oninput: (e: InputEvent) => {
								name = (e.target as HTMLInputElement).value;
								error = "";
							},
						}),
						m("button.primary", "Join or create"),
					]),
					m("p.error", { role: "alert" }, error),
					m(
						"button.link",
						{ type: "button", onclick: () => enter(randomRoomName()) },
						"Create a room with a random name",
					),
				]),
				rooms.length > 0 &&
					m("section", [
						m("h2", "Your rooms"),
						m(
							"ul.rooms",
							rooms.map((room) =>
								m("li", { key: room }, [
									m(m.route.Link, { href: `/room/${room}` }, room),
									m(
										"button.link",
										{
											type: "button",
											"aria-label": `Remove ${room} from this list`,
											onclick: () => forgetRoom(room),
										},
										"Remove",
									),
								]),
							),
						),
					]),
			]);
		},
	};
};
