const fallbackApiBaseUrl="http://localhost:4000";
export function getApiBaseUrl(value:string|undefined):string{return (value?.trim()||fallbackApiBaseUrl).replace(/\/$/,"")}
export const API_BASE_URL=getApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL);
