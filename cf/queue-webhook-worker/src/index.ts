import { env } from "cloudflare:workers";
import type {Job} from "./types"

export default {
	async fetch(request) : Promise<Response>
	{
		if(request.method !== "POST") return new Response("Method not allowed",{status:405});
		const job = await request.json<Job>();
		await env.MY_QUEUE.send(job);
		return new Response("queued",{status:202});
	},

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
	console.log("Hello there!");
	console.log(`Handling job of type ${job.type} with payload:`,job.payload);
}