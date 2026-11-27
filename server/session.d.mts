export function createSessionVerifier(options?: { key?: string }): (token: string) => Promise<'ok' | 'invalid' | 'unavailable'>;
