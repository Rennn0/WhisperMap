import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { ClientEvent, RoomMessage, ServerEvent } from "../../durable-objects/src/types";
import { me } from "../src/me";
import { Room } from "../src/room";

/** Stands in for the browser's WebSocket and lets a test play the server. */
class FakeSocket {
	static all: FakeSocket[] = [];
	sent: ClientEvent[] = [];
	onmessage: ((e: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;

	constructor() {
		FakeSocket.all.push(this);
	}
	send(raw: string) {
		this.sent.push(JSON.parse(raw) as ClientEvent);
	}
	close() {}
	receive(event: ServerEvent) {
		this.onmessage?.({ data: JSON.stringify(event) });
	}
}

const latest = () => FakeSocket.all.at(-1)!;

const message = (id: number, from: Partial<RoomMessage> = {}): RoomMessage => ({
	id,
	clientId: `c${id}`,
	userId: "someone",
	type: "text",
	data: `message ${id}`,
	at: 0,
	...from,
});

const snapshot = (...messages: RoomMessage[]): ServerEvent => ({
	type: "snapshot",
	users: [{ id: me.id, name: "anonym", active: true }],
	messages,
});

const reconnect = () => {
	latest().onclose?.();
	vi.advanceTimersByTime(1000);
};

let room: Room;

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("WebSocket", FakeSocket);
	FakeSocket.all = [];
	me.name = "";
	room = new Room("test", () => {});
});

afterEach(() => {
	room.close();
	vi.useRealTimers();
});

it("sends an unconfirmed message again after reconnecting", () => {
	latest().receive(snapshot());
	room.send("hi");
	const [first] = latest().sent;

	reconnect();
	latest().receive(snapshot());
	expect(latest().sent).toEqual([first]);
	expect(room.outbox).toHaveLength(1);

	const { clientId } = room.outbox[0];
	latest().receive({ type: "message", message: message(1, { clientId, userId: me.id }) });
	expect(room.outbox).toEqual([]);
	expect(room.messages).toHaveLength(1);
});

it("doesn't repeat a message that arrived before the connection dropped", () => {
	latest().receive(snapshot());
	room.send("hi");
	const { clientId } = room.outbox[0];

	reconnect();
	latest().receive(snapshot(message(1, { clientId, userId: me.id })));
	expect(latest().sent).toEqual([]);
	expect(room.outbox).toEqual([]);
});

it("keeps loaded history when nothing was missed", () => {
	latest().receive(snapshot(message(3), message(4)));
	room.loadEarlier();
	latest().receive({ type: "history", messages: [message(1), message(2)] });

	reconnect();
	latest().receive(snapshot(message(4), message(5)));
	expect(room.messages.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5]);
	expect(room.hasEarlier).toBe(false);
});

it("starts over when messages are missing in between", () => {
	latest().receive(snapshot(message(1), message(2)));

	reconnect();
	latest().receive(snapshot(message(60), message(61)));
	expect(room.messages.map(({ id }) => id)).toEqual([60, 61]);
	expect(room.hasEarlier).toBe(true);
});

it("replaces a connection that stays silent after sending", () => {
	latest().receive(snapshot());
	vi.advanceTimersByTime(60_000);
	expect(FakeSocket.all).toHaveLength(1);

	room.send("hi");
	vi.advanceTimersByTime(11_000);
	expect(FakeSocket.all).toHaveLength(2);
});

it("keeps a refused message, but doesn't send it again", () => {
	latest().receive(snapshot());
	room.send("hi");
	latest().receive({ type: "error", err: "invalid message" });
	expect(room.outbox[0].error).toBe("invalid message");

	reconnect();
	latest().receive(snapshot());
	expect(latest().sent).toEqual([]);
});

it("brings your name into the room", () => {
	me.name = "Luka";
	latest().receive(snapshot());
	expect(latest().sent).toEqual([{ type: "rename", name: "Luka" }]);
});
