import { load, randomId, save } from "./me";

/** The names the worker accepts (durable-objects/src/index.ts). */
export const isRoomName = (name: string): boolean => /^[\w-]{1,64}$/.test(name);

/** Rooms have no password, so the name has to be hard to guess: "3f9a-1c02-77be". */
export const randomRoomName = (): string =>
	randomId()
		.slice(0, 12)
		.replace(/.{4}(?=.)/g, "$&-");

/** Rooms this browser has been in, latest first. The worker has no list of rooms to ask for. */
export const savedRooms = (): string[] => (load("chat.rooms") ?? "").split(" ").filter(Boolean);

export const forgetRoom = (name: string): void =>
	save(
		"chat.rooms",
		savedRooms()
			.filter((room) => room !== name)
			.join(" "),
	);

export const rememberRoom = (name: string): void => {
	forgetRoom(name);
	save("chat.rooms", [name, ...savedRooms()].slice(0, 20).join(" "));
};
