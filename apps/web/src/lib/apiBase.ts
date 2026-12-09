/**
 * Where the browser sends calls to our API.
 * On the live site that is the site's own /api, which Vercel forwards to the server (see vercel.json).
 * That way people never need to reach the server's address directly, which some networks cannot.
 * While developing, it goes straight to VITE_API_URL (the local server).
 */
export const API_BASE: string = import.meta.env.PROD ? '/api' : ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().replace(/\/$/, '')
