import {describe,expect,it} from "vitest";
import {getApiBaseUrl} from "./api";
describe("getApiBaseUrl",()=>{it("uses the local API by default",()=>{expect(getApiBaseUrl(undefined)).toBe("http://localhost:4000")});it("trims whitespace and a trailing slash",()=>{expect(getApiBaseUrl(" https://api.example.test/ ")).toBe("https://api.example.test")})});
