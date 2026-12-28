const memory = new Map<string, string>();

/** Reads localStorage, or plain memory where the browser blocks it. */
export const load = (key: string): string | undefined => {
	try {
		return localStorage.getItem(key) ?? memory.get(key);
	} catch {
		return memory.get(key);
	}
};

export const save = (key: string, value: string): void => {
	memory.set(key, value);
	try {
		localStorage.setItem(key, value);
	} catch {
		// Blocked or full: the value lasts until this tab closes.
	}
};

/** 128 random bits. crypto.randomUUID would need HTTPS, which a LAN address doesn't have. */
export const randomId = (): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");

const id = load("chat.id") ?? randomId();
save("chat.id", id);

/**
 * Who this browser is. The id is made once and kept. It is random rather than computed from
 * the machine and region, because two identical laptops in one office would compute the same
 * id and the server would treat them as one person.
 */
export const me = {
	id,
	// Read every time: another tab may have changed it.
	get name(): string {
		return load("chat.name") ?? "";
	},
	set name(name: string) {
		save("chat.name", name);
	},
};
