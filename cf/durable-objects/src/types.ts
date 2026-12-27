export interface User { id: string, name: string };

export interface RoomMessage {
    id: number,
    clientId: string,
    userId: string,
    type: "text" | "voice" | "poll",
    data: string,
    at: number
};

export type ClientEvent =
    { type: "text", clientId: string, text: string } |
    { type: "history", before: number };

export type ServerEvent =
    { type: "snapshot", users: User[], messages: RoomMessage[] } |
    { type: "user", user: User } |
    { type: "message", message: RoomMessage } |
    { type: "history", messages: RoomMessage[] } |
    { type: "error", err: string };

export const parseClientEvent = (raw: string): ClientEvent | null => {
    let data: Record<string, unknown> | null;
    try {
        data = JSON.parse(raw) as Record<string, unknown> | null;
    } catch {
        return null;
    }

    switch (data?.type) {
        case "text": {
            const { clientId, text } = data;
            if (typeof clientId !== "string" || !clientId || clientId.length > 64) return null;
            if (typeof text !== "string" || !text.trim() || text.length > 4000) return null;
            return { type: "text", clientId, text: text.trim() };
        }
        case "history": {
            return typeof data.before === "number" ? { type: "history", before: data.before } : null;
        }
        default: return null;
    }
}