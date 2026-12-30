import { DurableObject, env } from "cloudflare:workers";

export class UserStore extends DurableObject<Env> {
	  constructor(ctx: DurableObjectState, env: Env){
		super(ctx,env);
	  }
}