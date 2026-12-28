import type { ClientEvent, RoomMessage, ServerEvent, User } from "../../durable-objects/src/types";
import { me, randomId } from "./me";

/**
 * Where the rooms worker is. Unset means this page's own origin, which the dev server proxies.
 * If the worker is deployed on another host, build with VITE_ROOM_SERVER=wss://that-host.
 */
const SERVER: string = import.meta.env.VITE_ROOM_SERVER || location.origin.replace(/^http/, "ws");

const CONFIRM_TIMEOUT = 10_000;
const MAX_RETRY_DELAY = 30_000;

/** A message of ours that the server hasn't confirmed yet. */
export interface Draft {
	clientId: string;
	text: string;
	at: number;
	/** Why the server refused it, if it did. */
	error?: string;
}

/** A live connection to one room. Calls `changed` whenever its public fields move. */
export class Room {
	status: "connecting" | "open" | "retrying" = "connecting";
	users = new Map<string, User>();
	messages: RoomMessage[] = [];
	outbox: Draft[] = [];
	hasEarlier = false;
	loadingEarlier = false;

	private socket?: WebSocket;
	private retryTimer?: ReturnType<typeof setTimeout>;
	private confirmTimer?: ReturnType<typeof setTimeout>;
	private failures = 0;

	constructor(
		readonly name: string,
		private readonly changed: () => void,
	) {
		this.connect();
	}

	send(text: string): void {
		const draft: Draft = { clientId: randomId(), text, at: Date.now() };
		this.outbox.push(draft);
		this.transmit({ type: "text", clientId: draft.clientId, text });
		this.expectConfirmation();
	}

	/** Names are stored per room, so this room has to be told when ours differs. */
	syncName(): void {
		if (me.name && me.name !== this.users.get(me.id)?.name)
			this.transmit({ type: "rename", name: me.name });
	}

	loadEarlier(): void {
		if (this.status !== "open" || this.loadingEarlier) return;
		this.loadingEarlier = true;
		this.transmit({ type: "history", before: this.messages[0].id });
	}

	/** The browser is awake or online again: try now instead of waiting for the next retry. */
	wake(): void {
		if (this.status !== "open") this.connect();
	}

	/** The connection is gone: try again, waiting longer after each failure. */
	lost(): void {
		this.close();
		this.status = "retrying";
		this.loadingEarlier = false;
		const delay = Math.min(MAX_RETRY_DELAY, 500 * 2 ** this.failures++);
		this.retryTimer = setTimeout(() => this.connect(), delay * (0.5 + Math.random() / 2));
		this.changed();
	}

	close(): void {
		clearTimeout(this.retryTimer);
		clearTimeout(this.confirmTimer);
		if (!this.socket) return;
		this.socket.onmessage = this.socket.onclose = null;
		this.socket.close();
		this.socket = undefined;
	}

	private connect(): void {
		this.close();
		this.socket = new WebSocket(`${SERVER}/room/${this.name}?userId=${me.id}`);
		this.socket.onclose = () => this.lost();
		this.socket.onmessage = ({ data }) => {
			this.receive(JSON.parse(data) as ServerEvent);
			this.changed();
		};
	}

	private transmit(event: ClientEvent): void {
		if (this.status === "open") this.socket?.send(JSON.stringify(event));
	}

	private receive(event: ServerEvent): void {
		switch (event.type) {
			case "snapshot":
				this.restore(event.users, event.messages);
				break;
			case "message":
				this.add(event.message);
				this.expectConfirmation();
				break;
			case "history":
				this.messages.unshift(...event.messages);
				this.loadingEarlier = false;
				// Ids start at 1 in every room.
				this.hasEarlier = event.messages.length > 0 && event.messages[0].id > 1;
				break;
			case "user":
			case "left":
			case "renamed":
				this.users.set(event.user.id, event.user);
				break;
			case "error": {
				// Errors don't say what they are about, but the server answers in order and only
				// texts can be refused, so it is the oldest one still waiting.
				const refused = this.outbox.find((draft) => !draft.error);
				if (refused) refused.error = event.err;
				this.expectConfirmation();
			}
		}
	}

	/** Catches up after connecting: `latest` is only the newest page of the conversation. */
	private restore(users: User[], latest: RoomMessage[]): void {
		this.status = "open";
		this.failures = 0;
		this.users = new Map(users.map((user) => [user.id, user]));

		// If the page doesn't reach back to what we have, messages are missing in between.
		// Start over from the page then, instead of showing a conversation with a hidden hole.
		const newest = this.messages.at(-1)?.id;
		if (!latest.some((message) => message.id === newest)) this.messages = [];
		for (const message of latest) this.add(message);
		this.hasEarlier = this.messages.length > 0 && this.messages[0].id > 1;

		// Repeats are safe: the server stores each clientId once.
		for (const { clientId, text, error } of this.outbox)
			if (!error) this.transmit({ type: "text", clientId, text });
		this.expectConfirmation();
		this.syncName();
	}

	private add(message: RoomMessage): void {
		if (message.userId === me.id)
			this.outbox = this.outbox.filter((draft) => draft.clientId !== message.clientId);
		// Anything not newer is a repeat, or belongs to an earlier page we haven't loaded.
		if (message.id > (this.messages.at(-1)?.id ?? 0)) this.messages.push(message);
	}

	/** A connection can die without closing, so silence after sending means it is lost. */
	private expectConfirmation(): void {
		clearTimeout(this.confirmTimer);
		if (this.status === "open" && this.outbox.some((draft) => !draft.error))
			this.confirmTimer = setTimeout(() => this.lost(), CONFIRM_TIMEOUT);
	}
}
