import { jest } from "@jest/globals";
import {
  alert,
  createNote,
  getApiKey,
  insertNoteContent,
  openNote,
  prompt,
  requireApiKey
} from "../lib/api/amplenote.js";

function createAppMock(overrides = {}) {
  return {
    settings: { "Gemini API Key": "  secret-key-123  " },
    alert: jest.fn().mockResolvedValue(null),
    prompt: jest.fn().mockResolvedValue([]),
    createNote: jest.fn().mockResolvedValue("uuid-123"),
    insertNoteContent: jest.fn().mockResolvedValue(undefined),
    navigate: jest.fn().mockResolvedValue(true),
    ...overrides
  };
}

describe("amplenote API — getApiKey & requireApiKey", () => {
  test("Happy Path: trims and returns valid API key", async () => {
    const app = createAppMock();
    expect(getApiKey(app)).toBe("secret-key-123");
    expect(await requireApiKey(app)).toBe("secret-key-123");
    expect(app.alert).not.toHaveBeenCalled();
  });

  test("Edge Cases: returns empty string for non-string or whitespace-only settings", () => {
    expect(getApiKey(createAppMock({ settings: { "Gemini API Key": 12345 } }))).toBe("");
    expect(getApiKey(createAppMock({ settings: { "Gemini API Key": "   " } }))).toBe("");
    expect(getApiKey(null)).toBe("");
  });

  test("Error Handling: requireApiKey alerts once and returns null when key is missing", async () => {
    const app = createAppMock({ settings: {} });
    const key = await requireApiKey(app);
    expect(key).toBeNull();
    expect(app.alert).toHaveBeenCalledTimes(1);
    expect(app.alert.mock.calls[0][0]).toContain("Gemini API Key");
  });
});

describe("amplenote API — prompt, alert, createNote", () => {
  test("Happy Path: delegates to app methods", async () => {
    const app = createAppMock();
    await alert(app, "Hello", { preface: "Critic Reviewer" });
    await prompt(app, "Pick", { inputs: [] });
    const uuid = await createNote(app, "Title", ["-reports/-critics"]);

    expect(app.alert).toHaveBeenCalledWith("Hello", { preface: "Critic Reviewer" });
    expect(app.prompt).toHaveBeenCalledWith("Pick", { inputs: [] });
    expect(uuid).toBe("uuid-123");
  });

  test("Error Handling: throws clear error when app or method is missing", async () => {
    await expect(alert(null, "Hello")).rejects.toThrow('app.alert');
    await expect(prompt({}, "Pick", {})).rejects.toThrow('app.prompt');
    await expect(createNote({}, "Title", [])).rejects.toThrow('app.createNote');
  });
});

describe("amplenote API — insertNoteContent & openNote", () => {
  test("Happy Path: trims uuid and inserts/navigates", async () => {
    const app = createAppMock();
    await insertNoteContent(app, "  note-abc  ", "# Body");
    await openNote(app, "  note-abc  ");

    expect(app.insertNoteContent).toHaveBeenCalledWith({ uuid: "note-abc" }, "# Body", { atEnd: true });
    expect(app.navigate).toHaveBeenCalledWith("https://www.amplenote.com/notes/note-abc");
  });

  test("Error Handling: throws when navigation is declined", async () => {
    const app = createAppMock({ navigate: jest.fn().mockResolvedValue(false) });
    await expect(openNote(app, "note-abc")).rejects.toThrow("declined to navigate");
  });

  test("Error Handling / Regression: rejects missing or blank note UUID", async () => {
    const app = createAppMock();
    await expect(insertNoteContent(app, "", "content")).rejects.toThrow("missing note UUID");
    await expect(insertNoteContent(app, null, "content")).rejects.toThrow("missing note UUID");
    await expect(openNote(app, "   ")).rejects.toThrow("missing note UUID");
    await expect(openNote(app, undefined)).rejects.toThrow("missing note UUID");
    expect(app.insertNoteContent).not.toHaveBeenCalled();
    expect(app.navigate).not.toHaveBeenCalled();
  });
});
