import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseForm, safeRelativePath, unwrap, userMessageForDbError, UserFacingError } from "./form-post-handler";

describe("safeRelativePath", () => {
  it("keeps same-site relative paths with query strings", () => {
    expect(safeRelativePath("/trades/abc?tab=1", "/")).toBe("/trades/abc?tab=1");
  });
  it.each([
    ["https://evil.example/x"],
    ["//evil.example/x"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    [""],
    ["/\t/evil.example"],
    ["/\n/evil.example"],
    ["/\r/evil.example"],
    ["/\u0000x"],
  ])("falls back for %s", (value) => {
    expect(safeRelativePath(value, "/")).toBe("/");
  });
  it("falls back when the field is missing or a file", () => {
    expect(safeRelativePath(null, "/home")).toBe("/home");
    expect(safeRelativePath(new File([], "x"), "/home")).toBe("/home");
  });
});

describe("unwrap", () => {
  it("returns data when there is no error", () => {
    expect(unwrap({ data: 1, error: null })).toBe(1);
  });
  it("throws the database message as a user-facing error", () => {
    expect(() => unwrap({ data: null, error: { message: "起票者本人は承認・却下できません" } })).toThrow(UserFacingError);
  });
});

describe("parseForm", () => {
  const schema = z.object({ quantity: z.coerce.number().positive("数量は正の数で入力してください") });
  it("parses and coerces valid input", () => {
    const form = new FormData();
    form.set("quantity", "12.5");
    expect(parseForm(schema, form)).toEqual({ quantity: 12.5 });
  });
  it("throws the validation message for invalid input", () => {
    const form = new FormData();
    form.set("quantity", "-1");
    expect(() => parseForm(schema, form)).toThrow("数量は正の数");
  });
});

describe("userMessageForDbError", () => {
  it("passes through business-rule messages raised by our functions (P0001)", () => {
    expect(userMessageForDbError({ code: "P0001", message: "起票者本人は承認・却下できません" })).toBe("起票者本人は承認・却下できません");
  });
  it("hides raw database details behind a plain message", () => {
    expect(userMessageForDbError({ code: "42501", message: "new row violates row-level security policy for table \"lots\"" }))
      .toBe("この操作を行う権限がありません");
    expect(userMessageForDbError({ code: "23505", message: "duplicate key value violates unique constraint \"participants_code_key\"" }))
      .toBe("同じコードのデータが既にあります");
    expect(userMessageForDbError({ code: "23514", message: "violates check constraint \"participant_basis_matches_kind\"" }))
      .toBe("入力値が登録条件を満たしていません");
    expect(userMessageForDbError({ code: "XX000", message: "internal" })).toBe("処理に失敗しました。もう一度お試しください。");
    expect(userMessageForDbError({ message: "no code" })).toBe("処理に失敗しました。もう一度お試しください。");
  });
});
