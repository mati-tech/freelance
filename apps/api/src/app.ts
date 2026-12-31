import {Hono} from "hono";
import {cors} from "hono/cors";
export interface AppEnvironment{FRONTEND_ORIGIN?:string;FRONTEND_ORIGINS?:string}
export function createApp(env:AppEnvironment=process.env){const allowedOrigins=(env.FRONTEND_ORIGINS??env.FRONTEND_ORIGIN??"http://localhost:3000").split(",").map((origin)=>origin.trim()).filter(Boolean);const app=new Hono();app.use("*",cors({origin:allowedOrigins,allowMethods:["GET","POST","PUT","PATCH","DELETE","OPTIONS"],allowHeaders:["Content-Type","Authorization"],credentials:true,maxAge:600}));app.get("/",(c)=>c.json({name:"freelance-api",status:"ok"}));app.get("/health",(c)=>c.json({status:"ok"}));return app}
