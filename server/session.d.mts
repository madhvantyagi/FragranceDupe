export function createSessionVerifier(options?: { key?: string; allowGuest?: boolean }): (token: string) => Promise<'ok' | 'invalid' | 'unavailable'>;
