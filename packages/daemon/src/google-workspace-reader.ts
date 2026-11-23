// Internal-only: tokenExchange must be the result of the trusted OAuth token exchange, never
// agent/user arguments. Matching metadata is not proof of the live grant without that exchange.
const REQUIRED_SCOPES = [
	"https://www.googleapis.com/auth/calendar.events.readonly",
	"https://www.googleapis.com/auth/tasks.readonly",
] as const;
const MAX_PAGES = 20;
const MAX_REQUESTS = 100;
const REQUEST_TIMEOUT_MS = 10_000;

type TokenExchange = { accessToken: string; grantedScopes: readonly string[] };
export type GoogleBriefWindow = { timeMin: string; timeMax: string };
export type GoogleEvent = {
	id: string;
	summary?: string;
	start?: { date?: string; dateTime?: string };
	end?: { date?: string; dateTime?: string };
};
export type GoogleTaskList = { id: string; title?: string };
export type GoogleTask = { id: string; listId: string; title?: string; notes?: string; due?: string };
export type GoogleWorkspaceBrief = {
	events: GoogleEvent[];
	taskLists: GoogleTaskList[];
	tasks: GoogleTask[];
};

export type GoogleReaderInput = {
	/** Supplied by trusted OAuth exchange code; do not build from caller-provided scope claims. */
	tokenExchange: TokenExchange;
	window: GoogleBriefWindow;
	/** For deterministic offline tests only. */
	fetchImpl?: typeof fetch;
};

function record(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Google response");
	return value as Record<string, unknown>;
}

function requiredString(value: unknown): string {
	if (typeof value !== "string" || !value) throw new Error("Invalid Google response");
	return value;
}

function optionalString(value: unknown): string | undefined {
	if (value === undefined) return undefined;
	return requiredString(value);
}

function datePoint(value: unknown): { date?: string; dateTime?: string } | undefined {
	if (value === undefined) return undefined;
	const point = record(value);
	return { date: optionalString(point.date), dateTime: optionalString(point.dateTime) };
}

function validTime(value: string): boolean {
	if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return false;
	const date = value.slice(0, 10);
	const midnight = new Date(`${date}T00:00:00Z`);
	return Number.isFinite(midnight.getTime()) && midnight.toISOString().slice(0, 10) === date && Number.isFinite(Date.parse(value));
}

/** No Google response body, token, URL query or transport exception is ever surfaced as an error. */
export async function readGoogleWorkspaceBrief({ tokenExchange, window, fetchImpl = fetch }: GoogleReaderInput): Promise<GoogleWorkspaceBrief> {
	const { grantedScopes, accessToken } = tokenExchange;
	if (
		!Array.isArray(grantedScopes) ||
		grantedScopes.length !== REQUIRED_SCOPES.length ||
		!REQUIRED_SCOPES.every((scope) => grantedScopes.includes(scope)) ||
		typeof accessToken !== "string" || !accessToken
	) throw new Error("Google read-only scopes do not match the token exchange");
	if (!validTime(window.timeMin) || !validTime(window.timeMax) || Date.parse(window.timeMin) >= Date.parse(window.timeMax)) {
		throw new Error("Invalid Google brief window");
	}

	let requests = 0;
	async function pages(base: string, params: Record<string, string>): Promise<Record<string, unknown>[]> {
		const items: Record<string, unknown>[] = [];
		let pageToken: string | undefined;
		const seen = new Set<string>();
		for (let page = 0; page < MAX_PAGES; page++) {
			if (++requests > MAX_REQUESTS) throw new Error("Google pagination did not complete");
			const url = new URL(base);
			for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
			if (pageToken) url.searchParams.set("pageToken", pageToken);
			let response: Response;
			try {
				response = await fetchImpl(url.toString(), {
					method: "GET",
					redirect: "error",
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
					headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
				});
			} catch {
				throw new Error("Google request failed or timed out");
			}
			if (response.redirected || !response.ok) throw new Error(`Google request failed (HTTP ${response.status})`);
			let body: Record<string, unknown>;
			try {
				body = record(await response.json());
			} catch {
				throw new Error("Invalid Google response");
			}
			if (body.items !== undefined && !Array.isArray(body.items)) throw new Error("Invalid Google response");
			for (const item of (body.items ?? []) as unknown[]) items.push(record(item));
			if (body.nextPageToken === undefined) return items;
			pageToken = requiredString(body.nextPageToken);
			if (seen.has(pageToken)) throw new Error("Google pagination did not complete");
			seen.add(pageToken);
		}
		throw new Error("Google pagination did not complete");
	}

	const eventRows = await pages("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
		timeMin: window.timeMin, timeMax: window.timeMax, singleEvents: "true", orderBy: "startTime",
		maxResults: "2500", fields: "nextPageToken,items(id,summary,start(date,dateTime),end(date,dateTime))",
	});
	const events = eventRows.map((row): GoogleEvent => ({
		id: requiredString(row.id), summary: optionalString(row.summary), start: datePoint(row.start), end: datePoint(row.end),
	}));
	const listRows = await pages("https://tasks.googleapis.com/tasks/v1/users/@me/lists", {
		maxResults: "100", fields: "nextPageToken,items(id,title)",
	});
	const taskLists = listRows.map((row): GoogleTaskList => ({ id: requiredString(row.id), title: optionalString(row.title) }));
	const tasks: GoogleTask[] = [];
	for (const list of taskLists) {
		const rows = await pages(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(list.id)}/tasks`, {
			showCompleted: "false", showHidden: "false", maxResults: "100",
			fields: "nextPageToken,items(id,title,notes,due,status)",
		});
		for (const row of rows) {
			if (row.status !== "needsAction" && row.status !== "completed") throw new Error("Invalid Google response");
			if (row.status === "needsAction") tasks.push({
				id: requiredString(row.id), listId: list.id, title: optionalString(row.title),
				notes: optionalString(row.notes), due: optionalString(row.due),
			});
		}
	}
	return { events, taskLists, tasks };
}
