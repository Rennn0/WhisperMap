import { env } from "cloudflare:workers";
import type { Job } from "./types"

async function isAuthorized(request: Request): Promise<boolean> {
	const authToken = request.headers.get("token") ?? new URL(request.url).searchParams.get("token") ?? "";
	const expectedToken = env.QUEUE_TOKEN;
	const enc = new TextEncoder();
	const [a, b] = await Promise.all([
		crypto.subtle.digest("SHA-256", enc.encode(authToken)),
		crypto.subtle.digest("SHA-256", enc.encode(expectedToken))
	]);
	return crypto.subtle.timingSafeEqual(a, b);
}

export default {
	async fetch(request): Promise<Response> {
		if (request.method !== "POST") return new Response(null, { status: 405 });
		if (!await isAuthorized(request)) return new Response(null, { status: 401 });

		let job: Job;
		try {
			job = await request.json<Job>();
		} catch {
			return new Response(null, { status: 400 });
		}

		await env.MY_QUEUE.send(job);
		return new Response(null, { status: 202 });
	},

	async queue(batch): Promise<void> {
		for (const msg of batch.messages) {
			try {
				await handleJob(msg.body);
				msg.ack();
			} catch (error) {	
				console.error(`Job ${msg.id} failed:`, error);
				msg.retry();
			}
		}
	}

} satisfies ExportedHandler<Env, Job>;

const handleJob = async (job: Job): Promise<void> => {
	console.log(`Handling job of type ${job.type} with payload:`, job.payload);
}