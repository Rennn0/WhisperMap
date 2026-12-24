import { env } from "cloudflare:workers";
import type {Job} from "./types"

// async function isAuthorized(request:Request) : Promise<boolean>
// {
// 	const authHeader = request.headers.get("Authorization") ?? "";
// 	const expectedToken = env.QUEUE_TOKEN;
// 	const enc = new TextEncoder();
// 	const [a,b] = await Promise.all([
// 		crypto.subtle.digest("SHA-256",enc.encode(authHeader)),
// 		crypto.subtle.digest("SHA-256",enc.encode(expectedToken))
// 	]);
// 	return crypto.subtle.timingSafeEqual(a,b);
// }

export default {
	// async fetch(request) : Promise<Response>
	// {
	// 	if(request.method !== "POST") return new Response(null,{status:405});
	// 	if(!await isAuthorized(request)) return new Response(null,{status:401});
		
	// 	const job = await request.json<Job>();
	// 	await env.MY_QUEUE.send(job);
	// 	return new Response("queued",{status:202});
	// },

	async queue(batch) : Promise<void> {
		for(const msg of batch.messages)
		{
			try {
				await handleJob(msg.body);
				msg.ack();
			} catch (error) {
				console.error(`Job ${msg.id} failed:`,error);
				msg.retry();
			}
		}
	}

} satisfies ExportedHandler<Env,Job>;
	
const handleJob = async (job:Job) : Promise<void> => {
	console.log(`Handling job of type ${job.type} with payload:`,job.payload);
}