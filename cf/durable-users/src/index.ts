import { DurableObject, env } from "cloudflare:workers";
import type { Profile } from "./types";
import { randomSecret, sha256 } from "./secret";

export class UserStore extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
	}

	public getProfile(): Profile | null {
		return this.ctx.storage.kv.get<Profile>("profile") ?? null;
	}

	public saveProfile(profile: Profile): void {
		this.ctx.storage.kv.put("profile", profile);
	}

	public async createSession(): Promise<string> {
		const secret = randomSecret();
		this.ctx.storage.kv.put(`session:${await sha256(secret)}`, Date.now());
		return secret;
	}

	public async verifyToken(token: string): Promise<boolean> {
		return this.ctx.storage.kv.get(`session:${await sha256(token)}`) !== undefined;
	}
}