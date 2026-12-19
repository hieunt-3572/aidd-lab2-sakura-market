import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-path-rules";

describe("isPublicPath", () => {
  it.each(["/login", "/api/auth/login", "/api/auth/logout"])("lets %s through without a session", (path) => {
    expect(isPublicPath(path)).toBe(true);
  });
  it.each(["/", "/trades", "/api/trades", "/api/auth", "/loginx", "/api/auth/loginx", "/admin/users"])("protects %s", (path) => {
    expect(isPublicPath(path)).toBe(false);
  });
});
