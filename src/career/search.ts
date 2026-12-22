// This module is shared by the browser and the scheduled Worker.
// Only a public, unfiltered feed is fetched. Ranking uses the account's profile.
export type Profile = {
  roles: string;
  skills: string;
  regions: string;
  avoid: string;
  remoteOnly: boolean;
  morning: string;
  evening: string;
  zone: string;
};
export type Listing = {
  title: string;
  company: string;
  place: string;
  remote: boolean;
  url: string;
  source: "Jobicy" | "Arbeitnow";
  published: number;
  expires: number;
  excerpt: string;
  tags: string;
};
export type Match = Listing & { reasons: string[] };
export type Feed = {
  listings: Listing[];
  unavailable: string[];
  fetchedAt: number;
};
export type Digest = {
  at: number;
  matches: Match[];
  unavailable: string[];
  checked: number;
  fetchedAt: number;
};
export type Schedule = {
  profile: Profile;
  next: number;
  latest: Digest | null;
  previous: Digest | null;
  error: string | null;
};
export function defaults(): Profile {
  return {
    roles: "",
    skills: "",
    regions: "",
    avoid: "",
    remoteOnly: false,
    morning: "07:00",
    evening: "19:00",
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  };
}
export const terms = (value: string) => [
  ...new Set(
    value
      .toLowerCase()
      .split(",")
      .map((v) => v.trim().replace(/\s+/g, " "))
      .filter(Boolean),
  ),
];
export function parseProfile(value: unknown): Profile {
  if (!value || typeof value !== "object")
    throw Error("Enter a career profile.");
  const v = value as Profile;
  for (const field of [v.roles, v.skills, v.regions, v.avoid]) {
    if (
      typeof field !== "string" ||
      field.length > 180 ||
      terms(field).length > 12 ||
      terms(field).some((term) => !words(term).trim()) ||
      /https?:|@|[\r\n]|(?:gsk_|sk-|ghp_)[a-z0-9]{8}/i.test(field)
    )
      throw Error(
        "Use up to 12 comma-separated keywords per field. Leave out links, email addresses and credentials.",
      );
  }
  if (!terms(v.roles).length && !terms(v.skills).length)
    throw Error("Add at least one role or skill.");
  if (
    typeof v.remoteOnly !== "boolean" ||
    typeof v.zone !== "string" ||
    v.zone.length > 64
  )
    throw Error("Invalid preferences.");
  try {
    new Intl.DateTimeFormat("en", { timeZone: v.zone });
  } catch {
    throw Error("Choose a valid time zone.");
  }
  for (const slot of [v.morning, v.evening])
    if (
      typeof slot !== "string" ||
      (slot && !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot))
    )
      throw Error("Enter a valid search time.");
  if (v.morning && v.morning === v.evening)
    throw Error("Choose different search times.");
  const { roles, skills, regions, avoid, remoteOnly, morning, evening, zone } =
    v;
  return { roles, skills, regions, avoid, remoteOnly, morning, evening, zone };
}
// Convert local wall time to an instant. Re-check the offset across DST changes.
// A time skipped by the spring transition is skipped for that day.
export function nextRun(p: Profile, after: number): number {
  if (!p.morning && !p.evening) return 0;
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: p.zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  function wall(t: number) {
    const parts = Object.fromEntries(
      format.formatToParts(t).map((x) => [x.type, Number(x.value)]),
    );
    return Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
    );
  }
  const minute = Math.floor(after / 60000) * 60000,
    local = wall(minute);
  const start = Math.floor(local / 86400000) * 86400000;
  for (let d = 0; d < 3; d++) {
    for (const slot of [p.morning, p.evening].filter(Boolean).sort()) {
      const [h, m] = slot.split(":").map(Number);
      const target = start + d * 86400000 + (h * 60 + m) * 60000;
      if (target <= local) continue;
      let instant = minute + target - local;
      instant += target - wall(instant);
      if (instant > after && wall(instant) === target) return instant;
    }
  }
  throw Error("No valid time found.");
}
function clean(value: unknown, size = 160) {
  if (Array.isArray(value)) value = value.join(" ");
  if (typeof value !== "string") return "";
  return value
    .slice(0, 4000)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, size);
}
export function listingURL(url: string, source: Listing["source"]) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      (source === "Jobicy"
        ? ["jobicy.com", "www.jobicy.com"]
        : ["www.arbeitnow.com", "arbeitnow.com"]
      ).includes(u.hostname)
    );
  } catch {
    return false;
  }
}
export function normalize(
  source: Listing["source"],
  input: unknown,
): Listing[] {
  const j = source === "Jobicy";
  const rows = (input as Record<string, unknown>)?.[j ? "jobs" : "data"];
  if (!Array.isArray(rows)) throw Error("Unrecognised " + source + " feed.");
  const output: Listing[] = [];
  for (const row of rows.slice(0, 100)) {
    if (
      !row ||
      typeof row.url !== "string" ||
      row.url.length > 1000 ||
      !listingURL(row.url, source)
    )
      continue;
    const title = clean(j ? row.jobTitle : row.title),
      company = clean(j ? row.companyName : row.company_name);
    if (!title || !company) continue;
    output.push({
      title,
      company,
      source,
      place: clean(j ? row.jobGeo : row.location) || "Check location",
      remote: j || row.remote === true,
      url: row.url,
      excerpt: clean(
        j ? row.jobExcerpt || row.jobDescription : row.description,
        420,
      ),
      tags: clean(
        j
          ? [row.jobLevel, row.jobIndustry, row.jobType]
          : [row.tags, row.job_types],
        220,
      ),
      published:
        (j ? Date.parse(row.pubDate) : Number(row.created_at) * 1000) || 0,
      expires: j ? Date.parse(row.expiryDate) || 0 : 0,
    });
  }
  if (rows.length && !output.length) throw Error("No usable listings.");
  return output;
}
const boards = [
  ["Jobicy", "https://jobicy.com/api/jobs?count=100"],
  ["Arbeitnow", "https://www.arbeitnow.com/api/job-board-api"],
] as const;
export async function fetchBoards(send: typeof fetch = fetch): Promise<Feed> {
  const results = await Promise.allSettled(
    boards.map(async ([source, url]) => {
      const options = {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(14000),
      } as const;
      const res = await send(url, options);
      if (!res.ok) throw Error(source + " unavailable");
      return normalize(source, await res.json());
    }),
  );
  if (results.every((r) => r.status === "rejected"))
    throw Error(
      "Both job boards are unavailable. Check your connection or the optional search service and try later.",
    );
  return {
    fetchedAt: Date.now(),
    listings: results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
    unavailable: boards
      .filter((_, i) => results[i].status === "rejected")
      .map(([source]) => source),
  };
}
function words(s: string) {
  return (
    " " +
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}+#]+/gu, " ")
      .trim() +
    " "
  );
}
// Normalise each keyword once per search, independent of the feed size.
function keywords(field: string) {
  return terms(field).map((term) => ({ term, needle: words(term) }));
}
export function rank(feed: Feed, profile: Profile, at = Date.now()): Digest {
  const roles = keywords(profile.roles),
    skills = keywords(profile.skills),
    regions = keywords(profile.regions),
    avoid = keywords(profile.avoid);
  const candidates: { score: number; job: Match }[] = [];
  for (const job of feed.listings) {
    if (
      (job.expires && job.expires <= at) ||
      (profile.remoteOnly && !job.remote)
    )
      continue;
    const title = words(job.title),
      category = words(job.tags),
      place = words(job.place);
    if (avoid.some((t) => (title + category).includes(t.needle))) continue;
    const global =
      job.remote &&
      /^(anywhere|worldwide|global|remote worldwide)$/i.test(job.place.trim());
    if (
      regions.length &&
      !global &&
      !regions.some((t) => place.includes(t.needle))
    )
      continue;
    const matches = roles.filter((t) => title.includes(t.needle));
    const searchable = title + category + words(job.excerpt);
    const skillMatches = skills.filter((t) => searchable.includes(t.needle));
    if (roles.length ? !matches.length : !skillMatches.length) continue;
    const reasons = [
      ...new Set([...matches, ...skillMatches].map((m) => m.term)),
    ];
    candidates.push({
      score: matches.length * 5 + skillMatches.length * 2,
      job: { ...job, reasons },
    });
  }
  candidates.sort(
    (a, b) => b.score - a.score || b.job.published - a.job.published,
  );
  const seen = new Set<string>(),
    matches: Match[] = [];
  for (const { job } of candidates) {
    const key = words(job.title + " " + job.company + " " + job.place);
    if (seen.has(key) || seen.has(job.url)) continue;
    seen.add(key);
    seen.add(job.url);
    matches.push(job);
    if (matches.length === 10) break;
  }
  return {
    matches,
    at,
    checked: feed.listings.length,
    unavailable: feed.unavailable,
    fetchedAt: feed.fetchedAt,
  };
}
export function describe(d: Digest) {
  if (!d.matches.length)
    return (
      "No matches among " +
      d.checked +
      " listings. Try broader roles or locations in Career Hub."
    );
  return (
    "I found " +
    d.matches.length +
    " matching " +
    (d.matches.length === 1 ? "role" : "roles") +
    ". " +
    d.matches
      .slice(0, 3)
      .map(
        (m, i) =>
          i +
          1 +
          ". " +
          m.title +
          " at " +
          m.company +
          " (" +
          m.place +
          "), via " +
          m.source +
          ".",
      )
      .join(" ") +
    " See Career Hub for the original links."
  );
}
