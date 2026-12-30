import { DurableObject } from "cloudflare:workers";
import { parseClientEvent, type RoomMessage, type ServerEvent, type SocketAttachment, type User } from "./types";

const PAGE_SIZE = 50;
const COLUMS = "id, client_id as clientId, user_id as userId, type, data, at";
type RoomMessageRow = RoomMessage & Record<string, SqlStorageValue>;

export class Room extends DurableObject<Env> {
    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        this.ctx.blockConcurrencyWhile(async () => {
            this.ctx.storage.sql.exec(`
                 CREATE TABLE IF NOT EXISTS messages (
                    id        INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_id TEXT NOT NULL,
                    user_id   TEXT NOT NULL,
                    type      TEXT NOT NULL,
                    data      TEXT NOT NULL,
                    at        INTEGER NOT NULL,
                    UNIQUE (user_id, client_id)
        )
                `);
        });
    }

    override fetch(request: Request): Response | Promise<Response> {
        if (request.headers.get("upgrade") !== "websocket") return new Response(null, { status: 426 });
        const url = new URL(request.url);
        const userId = url.searchParams.get("userId");
        if (!userId) return new Response(null, { status: 400 });
        const { 0: client, 1: server } = new WebSocketPair();
        this.ctx.acceptWebSocket(server, [userId]);
        const attachment: SocketAttachment = {
            userId
        }
        server.serializeAttachment(attachment)

        const user = this.getUser(userId) ?? { id: userId, name: "anonym", active: true };
        user.active = true;
        this.saveUser(user);

        this.send({ type: "snapshot", users: this.getUsers(), messages: this.getMessages() }, server);
        this.broadcast({ type: "user", user }, server);
        return new Response(null, { status: 101, webSocket: client });
    }

    override alarm(alarmInfo?: AlarmInvocationInfo): void | Promise<void> { }

    override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
        const event = typeof message === "string" ? parseClientEvent(message) : null;
        if (!event) return this.send({ type: "error", err: "invalid message" }, ws);

        const { userId } = ws.deserializeAttachment() as SocketAttachment;
        switch (event.type) {
            case "text": {
                const saved = this.insertMessage(userId, event.clientId, event.text, "text");
                if (saved) return this.broadcast({ type: "message", message: saved });

                const existing = this.findMessage(userId, event.clientId);
                if (existing) this.send({ type: "message", message: existing }, ws);
                return;
            }
            case "history": return this.send({ type: "history", messages: this.getMessages(event.before) }, ws);
            case "rename": return this.handleRename(event, userId, ws);
            case "auth": return await this.handleAuthAsync(event, userId, ws);

        }
    }

    override webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean): void | Promise<void> {
        console.log(`user left, reason ${reason}`);
        this.userOffline(ws);
    }

    override webSocketError(ws: WebSocket, error: unknown): void | Promise<void> {
        console.error(`socket error ${error}`);
        this.userOffline(ws);
    }

    private broadcast(event: ServerEvent, ws?: WebSocket) {
        for (const socket of this.ctx.getWebSockets())
            if (socket !== ws) this.send(event, socket);
    }
    private send(event: ServerEvent, ws: WebSocket) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event));
    }

    private getMessages(before: number = Number.MAX_SAFE_INTEGER): RoomMessage[] {
        return this.ctx.storage.sql.exec<RoomMessageRow>(`SELECT ${COLUMS} from messages WHERE id < ? ORDER BY id DESC LIMIT ?`, before, PAGE_SIZE).toArray().reverse();
    }

    private insertMessage(userId: string, clientId: string, data: string, type: RoomMessage["type"]): RoomMessage | undefined {
        return this.ctx.storage.sql.exec<RoomMessageRow>(`
            INSERT INTO messages (client_id,user_id,type,data,at)
            VALUES (?,?,?,?,?)
            ON CONFLICT (user_id,client_id) DO NOTHING
            RETURNING ${COLUMS}
            `, clientId, userId, type, data, Date.now()).toArray()[0];
    }

    private findMessage(userId: string, clientId: string): RoomMessage | undefined {
        return this.ctx.storage.sql.exec<RoomMessageRow>(`
            SELECT ${COLUMS} FROM messages WHERE user_id = ? AND client_id = ?
            `, userId, clientId).toArray()[0];
    }

    private getUsers(): User[] {
        return Array.from(this.ctx.storage.kv.list<User>({ prefix: "user:" }), ([x, u]) => u);
    }

    private saveUser(user: User): void {
        this.ctx.storage.kv.put<User>(this.userKey(user.id), user);
    }

    private getUser(userId: string): User | undefined {
        return this.ctx.storage.kv.get<User>(this.userKey(userId));
    }

    private userOffline(ws: WebSocket): void {
        const { userId } = ws.deserializeAttachment() as SocketAttachment;
        const stillConnected = this.ctx.getWebSockets(userId).some(s => s !== ws && s.readyState === WebSocket.OPEN);
        if (stillConnected) return;

        const user = this.getUser(userId);
        if (!user) return;
        user.active = false;
        this.saveUser(user);
        this.broadcast({ type: "left", user });
    }

    private userKey(id: string): string { return `user:${id}` };

    private handleRename(event: { type: "rename"; name: string; }, userId: string, ws: WebSocket): void {
        const user = this.getUser(userId);
        if (!user) return;

        user.name = event.name;
        this.saveUser(user);
        this.broadcast({ type: "renamed", user });
    }

    private async handleAuthAsync(event: { type: "auth"; token: string; }, userId: string, ws: WebSocket): Promise<void> {
        const userStore = this.env.USER_STORE.getByName(userId);
        const verified = await userStore.verifyToken(event.token);
        if (!verified) return this.send({ type: "authFailed" }, ws);

        const profile = userStore.getProfile();
    }
}