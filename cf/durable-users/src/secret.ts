const toHex = (bytes: Uint8Array): string => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
export const randomSecret = (): string => toHex(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (text: string): Promise<string> => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));