import {serve} from "@hono/node-server";
import {createApp} from "./app.js";
const port=Number.parseInt(process.env.PORT??"4000",10);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error("PORT must be a valid TCP port");
const app=createApp();
serve({fetch:app.fetch,port,hostname:"0.0.0.0"},(info)=>{console.info(`Freelance API listening on port ${info.port}`)});
