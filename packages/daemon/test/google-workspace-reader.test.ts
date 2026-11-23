import { describe, expect, it, vi } from "vitest";
import { readGoogleWorkspaceBrief } from "../src/google-workspace-reader.ts";

const scopes = [
	"https://www.googleapis.com/auth/calendar.events.readonly",
	"https://www.googleapis.com/auth/tasks.readonly",
];
const window = { timeMin: "2026-05-01T00:00:00Z", timeMax: "2026-05-08T00:00:00Z" };
const grant = { accessToken: "private-token", grantedScopes: scopes };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const input = (fetchImpl: typeof fetch, tokenExchange = grant) => ({ tokenExchange, window, fetchImpl });

describe("readGoogleWorkspaceBrief", () => {
	it("rejects impossible calendar dates before making requests", async () => {
		const fetchImpl = vi.fn();
		await expect(readGoogleWorkspaceBrief({
			...input(fetchImpl),
			window: { timeMin: "2026-02-30T00:00:00Z", timeMax: "2026-03-04T00:00:00Z" },
		})).rejects.toThrow("Invalid Google brief window");
		expect(fetchImpl).not.toHaveBeenCalled();
	});
	it("refuses missing, extra or duplicated scopes without making requests", async () => {
		const fetchImpl = vi.fn();
		for (const grantedScopes of [scopes.slice(0, 1), [...scopes, "email"], [...scopes, scopes[0]!]]) {
			await expect(readGoogleWorkspaceBrief(input(fetchImpl, { ...grant, grantedScopes }))).rejects.toThrow(
				"Google read-only scopes do not match the token exchange",
			);
		}
		expect(fetchImpl).not.toHaveBeenCalled();
	});

	it("uses fixed GET routes, bounded windows, pages, and includes overdue and undated open tasks", async () => {
		const calls: URL[] = [];
		const fetchImpl = vi.fn(async (url: string, options: RequestInit) => {
			const u = new URL(url);
			calls.push(u);
			expect(options.method).toBe("GET");
			expect(options.redirect).toBe("error");
			expect(options.signal).toBeInstanceOf(AbortSignal);
			expect(new Headers(options.headers).get("Authorization")).toBe("Bearer private-token");
			if (u.hostname === "www.googleapis.com") {
				expect(u.pathname).toBe("/calendar/v3/calendars/primary/events");
				expect(u.searchParams.get("timeMin")).toBe(window.timeMin);
				expect(u.searchParams.get("timeMax")).toBe(window.timeMax);
				expect(u.searchParams.get("singleEvents")).toBe("true");
				expect(u.searchParams.get("fields")).toContain("nextPageToken");
				return u.searchParams.has("pageToken")
					? json({ items: [{ id: "event-2", summary: "Second" }] })
					: json({ items: [{ id: "event-1", summary: "First" }], nextPageToken: "calendar-page" });
			}
			expect(u.hostname).toBe("tasks.googleapis.com");
			if (u.pathname === "/tasks/v1/users/@me/lists") return json({ items: [{ id: "list-1", title: "Tasks" }] });
			expect(u.pathname).toBe("/tasks/v1/lists/list-1/tasks");
			expect(u.searchParams.get("showCompleted")).toBe("false");
			expect(u.searchParams.has("dueMin")).toBe(false);
			expect(u.searchParams.has("dueMax")).toBe(false);
			return json({ items: [
				{ id: "overdue", title: "Old", status: "needsAction", due: "2020-01-01T00:00:00Z" },
				{ id: "undated", title: "Soon", status: "needsAction" },
				{ id: "done", title: "Done", status: "completed" },
			] });
		}) as typeof fetch;
		const result = await readGoogleWorkspaceBrief(input(fetchImpl));
		expect(result.events.map((e) => e.id)).toEqual(["event-1", "event-2"]);
		expect(result.taskLists).toEqual([{ id: "list-1", title: "Tasks" }]);
		expect(result.tasks.map((t) => t.id)).toEqual(["overdue", "undated"]);
		expect(calls).toHaveLength(4);
		expect(calls.every((u) => u.protocol === "https:" && !u.username && !u.password)).toBe(true);
		expect(calls[1]?.searchParams.get("pageToken")).toBe("calendar-page");
	});

	it("rejects invalid windows without requests", async () => {
		const fetchImpl = vi.fn();
		await expect(readGoogleWorkspaceBrief({ ...input(fetchImpl), window: { timeMin: window.timeMax, timeMax: window.timeMin } })).rejects.toThrow("Invalid Google brief window");
		expect(fetchImpl).not.toHaveBeenCalled();
	});

	it("fails clearly on repeated pagination rather than returning a partial brief", async () => {
		const fetchImpl = vi.fn(async () => json({ items: [], nextPageToken: "again" })) as typeof fetch;
		await expect(readGoogleWorkspaceBrief(input(fetchImpl))).rejects.toThrow("Google pagination did not complete");
		expect(fetchImpl).toHaveBeenCalledTimes(2);
	});

	it("follows task-list and task pages, preserving only open tasks", async () => {
		const fetchImpl = vi.fn(async (url: string) => {
			const u = new URL(url);
			if (u.hostname === "www.googleapis.com") return json({ items: [] });
			if (u.pathname.endsWith("/lists")) return u.searchParams.has("pageToken")
				? json({ items: [{ id: "b" }] })
				: json({ items: [{ id: "a" }], nextPageToken: "next-list" });
			if (u.pathname.includes("/a/")) return u.searchParams.has("pageToken")
				? json({ items: [{ id: "a2", status: "needsAction" }] })
				: json({ items: [{ id: "a1", status: "needsAction" }], nextPageToken: "next-task" });
			return json({ items: [{ id: "b1", status: "needsAction" }] });
		}) as typeof fetch;
		const brief = await readGoogleWorkspaceBrief(input(fetchImpl));
		expect(brief.tasks.map(({ id, listId }) => [id, listId])).toEqual([["a1", "a"], ["a2", "a"], ["b1", "b"]]);
		expect(fetchImpl).toHaveBeenCalledTimes(6);
	});

	it("rejects endless pagination at its page limit", async () => {
		let index = 0;
		const fetchImpl = vi.fn(async () => json({ items: [], nextPageToken: String(++index) })) as typeof fetch;
		await expect(readGoogleWorkspaceBrief(input(fetchImpl))).rejects.toThrow("Google pagination did not complete");
		expect(fetchImpl).toHaveBeenCalledTimes(20);
	});

	it("redacts HTTP bodies, tokens and transport failures", async () => {
		const body = "private-token secret error body";
		for (const fetchImpl of [
			vi.fn(async () => new Response(body, { status: 403 })) as typeof fetch,
			vi.fn(async () => { throw new Error(body); }) as typeof fetch,
			vi.fn(async () => ({ ...json({}), redirected: true, status: 302 })) as typeof fetch,
		]) {
			const error = await readGoogleWorkspaceBrief(input(fetchImpl)).catch((e: unknown) => e);
			expect(String(error)).not.toContain("private-token");
			expect(String(error)).not.toContain("secret error body");
		}
	});
});
