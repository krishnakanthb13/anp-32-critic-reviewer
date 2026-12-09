import { jest } from "@jest/globals";
import plugin from "../critic-reviewer.js";
import { STATUS_MESSAGES, TAG_CRITIC_REPORTS, TOPIC_MAX_LENGTH } from "../lib/constants.js";
import { runCriticReview } from "../lib/features/criticReview.js";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

function createAppMock(overrides = {}) {
  return {
    settings: { "Gemini API Key": "test-key" },
    alert: jest.fn().mockResolvedValue(null),
    prompt: jest.fn().mockResolvedValue(["gemini-4-hydrogen", "AI in Daily Life", "", true, false, true]),
    createNote: jest.fn().mockResolvedValue("note-uuid-1"),
    insertNoteContent: jest.fn().mockResolvedValue(undefined),
    navigate: jest.fn().mockResolvedValue(true),
    ...overrides
  };
}

function mockGeminiSuccess(text = "## Critique\n\nSolid analysis.") {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    url: "https://generativelanguage.googleapis.com/v1beta",
    json: jest.fn().mockResolvedValue({
      candidates: [{ content: { parts: [{ text }] } }]
    })
  });
}

describe("critic-reviewer entry & runCriticReview", () => {
  test("Happy Path: exports AI Critic Reviewer appOption and creates + opens formatted note", async () => {
    expect(typeof plugin.appOption["AI Critic Reviewer"]).toBe("function");

    const app = createAppMock();
    mockGeminiSuccess();

    await runCriticReview(app);

    expect(app.createNote).toHaveBeenCalledTimes(1);
    const [noteTitle, tags] = app.createNote.mock.calls[0];
    expect(noteTitle).toMatch(/^AI in Daily Life — \d{6}_\d{6}$/);
    expect(tags).toEqual([TAG_CRITIC_REPORTS]);

    expect(app.insertNoteContent).toHaveBeenCalledTimes(1);
    const [, markdown] = app.insertNoteContent.mock.calls[0];
    expect(markdown).toContain("## Critique");
    expect(markdown).toContain("> Topic: AI in Daily Life.");
    expect(markdown).toContain("> Model: gemini-4-hydrogen.");
    expect(markdown).toContain("> Keep It Simple: true.");
    expect(markdown).toContain("> Brainstorm the Details: false.");
    expect(markdown).toContain("> Multi-level Explanation: true.");

    expect(app.navigate).toHaveBeenCalledWith("https://www.amplenote.com/notes/note-uuid-1");
    expect(app.alert).toHaveBeenLastCalledWith(STATUS_MESSAGES.completed, { preface: "Critic Reviewer" });
  });

  test("Happy Path: custom topic overrides dropdown and emits truncation notice when oversized", async () => {
    const oversizedCustom = "x".repeat(TOPIC_MAX_LENGTH + 15);
    const app = createAppMock({
      prompt: jest.fn().mockResolvedValue(["gemini-3.1-flash-lite", "AI in Daily Life", oversizedCustom, false, false, false])
    });
    mockGeminiSuccess();

    await runCriticReview(app);

    expect(app.alert.mock.calls[0][0]).toContain(String(TOPIC_MAX_LENGTH));
    const [noteTitle] = app.createNote.mock.calls[0];
    expect(noteTitle.length).toBeLessThanOrEqual(TOPIC_MAX_LENGTH + " — 261209_100000".length);
  });

  test("Edge Cases: exits early on missing API key or cancelled prompt", async () => {
    const noKeyApp = createAppMock({ settings: {} });
    await runCriticReview(noKeyApp);
    expect(noKeyApp.prompt).not.toHaveBeenCalled();

    const cancelledApp = createAppMock({ prompt: jest.fn().mockResolvedValue(null) });
    await runCriticReview(cancelledApp);
    expect(cancelledApp.alert).toHaveBeenCalledWith(STATUS_MESSAGES.cancelled, { preface: "Critic Reviewer" });
    expect(cancelledApp.createNote).not.toHaveBeenCalled();
  });

  test("Error Handling: alerts user when Gemini fails or note creation fails", async () => {
    const app = createAppMock();
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      url: "https://generativelanguage.googleapis.com/v1beta",
      json: jest.fn().mockResolvedValue({})
    });

    await runCriticReview(app);
    expect(app.alert).toHaveBeenLastCalledWith(expect.stringContaining("Critic review generation failed."), {
      preface: "Critic Reviewer"
    });
    expect(app.createNote).not.toHaveBeenCalled();
  });

  test("Happy Path: parses string checkbox values without the Boolean('false') trap", async () => {
    const app = createAppMock({
      prompt: jest.fn().mockResolvedValue(["gemini-4-hydrogen", "AI in Daily Life", "", "false", "on", "0"])
    });
    mockGeminiSuccess();

    await runCriticReview(app);

    const [, markdown] = app.insertNoteContent.mock.calls[0];
    expect(markdown).toContain("> Keep It Simple: false.");
    expect(markdown).toContain("> Brainstorm the Details: true.");
    expect(markdown).toContain("> Multi-level Explanation: false.");
  });

  test("Edge Cases: accepts a label-keyed object prompt result", async () => {
    const app = createAppMock({
      prompt: jest.fn().mockResolvedValue({
        "Gemini Model variants": "gemini-4-hydrogen",
        "Critic Topic": "AI in Daily Life",
        "Custom Topic (optional - overrides the dropdown)": "",
        "Keep It Simple (Default: Extensive!)": true,
        "Brainstorm the Details": false,
        "Multi-level Explanation": true
      })
    });
    mockGeminiSuccess();

    await runCriticReview(app);

    expect(app.createNote).toHaveBeenCalledTimes(1);
    expect(app.insertNoteContent.mock.calls[0][1]).toContain("> Topic: AI in Daily Life.");
  });

  test("Data integrity: saves a visible truncation note for MAX_TOKENS output", async () => {
    const app = createAppMock();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: "https://generativelanguage.googleapis.com/v1beta",
      json: jest.fn().mockResolvedValue({
        candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "Partial critique" }] } }]
      })
    });

    await runCriticReview(app);

    const [, markdown] = app.insertNoteContent.mock.calls[0];
    expect(markdown).toContain("Partial critique");
    expect(markdown).toMatch(/output token limit/i);
  });

  test("Error Handling: alerts when the note cannot be created", async () => {
    const app = createAppMock({ createNote: jest.fn().mockRejectedValue(new Error("boom")) });
    mockGeminiSuccess();

    await runCriticReview(app);

    expect(app.alert).toHaveBeenLastCalledWith(expect.stringContaining("Could not create the critic review note."), {
      preface: "Critic Reviewer"
    });
    expect(app.insertNoteContent).not.toHaveBeenCalled();
    expect(app.navigate).not.toHaveBeenCalled();
  });

  test("Error Handling: alerts when writing content into the new note fails", async () => {
    const app = createAppMock({ insertNoteContent: jest.fn().mockRejectedValue(new Error("disk full")) });
    mockGeminiSuccess();

    await runCriticReview(app);

    expect(app.alert).toHaveBeenLastCalledWith(expect.stringContaining("Could not write the critic review"), {
      preface: "Critic Reviewer"
    });
    expect(app.navigate).not.toHaveBeenCalled();
  });

  test("Error Handling: alerts when the saved note cannot be opened", async () => {
    const app = createAppMock({ navigate: jest.fn().mockResolvedValue(false) });
    mockGeminiSuccess();

    await runCriticReview(app);

    expect(app.alert).toHaveBeenLastCalledWith(expect.stringContaining("could not be opened"), {
      preface: "Critic Reviewer"
    });
  });
});
