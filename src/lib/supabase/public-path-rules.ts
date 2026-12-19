/** Paths reachable without a session: the login screen and the sign-in/sign-out endpoints. */
const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout"];

export function isPublicPath(path: string): boolean {
  return PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}
