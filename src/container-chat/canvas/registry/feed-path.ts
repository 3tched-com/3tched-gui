/** True for the read-only feed branch of the state store. */
export function isFeedPath(p: string | undefined): boolean {
  return !!p && (p === '/plugins' || p.startsWith('/plugins/'));
}

/** Only JSON Pointer writes below a local key may reach the renderer store. */
export function isLocalPath(path: unknown): path is string {
  return typeof path === 'string' && /^\/[^/]/.test(path) &&
    !isFeedPath(path) && !/~(?![01])/.test(path) &&
    !/\/(?:__proto__|constructor|prototype)(?:\/|$)/.test(path);
}
