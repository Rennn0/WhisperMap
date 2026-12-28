import m from "mithril";
import { Lobby } from "./lobby";
import { me } from "./me";
import { hueOf } from "./people";
import { RoomPage } from "./room-page";
import { isRoomName } from "./rooms";

document.documentElement.style.setProperty("--me", String(hueOf(me.id)));

m.route(document.body, "/", {
	"/": Lobby,
	"/room/:name": {
		onmatch: ({ name }) => {
			if (!isRoomName(name)) m.route.set("/");
		},
		// Keyed, so that going from one room to another starts a new page and connection.
		render: ({ attrs: { name } }) => [m(RoomPage, { key: name, name })],
	},
});
