import {
  computeStatus,
  normalizeUnstop,
  normalizeDevpost,
  normalizeCodeforces,
} from "../services/liveEventsService.js";

const NOW = new Date("2026-11-28T12:00:00+05:30").getTime();
const DAY = 24 * 60 * 60 * 1000;

describe("live events: status", () => {
  it("open, closing soon, closed, upcoming", () => {
    expect(computeStatus({ deadline: new Date(NOW + 10 * DAY).toISOString(), open: true }, NOW)).toBe("OPEN");
    expect(computeStatus({ deadline: new Date(NOW + 2 * DAY).toISOString(), open: true }, NOW)).toBe("CLOSING_SOON");
    expect(computeStatus({ deadline: new Date(NOW - DAY).toISOString(), open: true }, NOW)).toBe("CLOSED");
    expect(computeStatus({ startDate: new Date(NOW + 5 * DAY).toISOString(), open: false }, NOW)).toBe("UPCOMING");
  });
});

describe("live events: Unstop", () => {
  it("maps college, place, prize, deadline and link", () => {
    const e = normalizeUnstop(
      {
        id: 1,
        title: "Krevo TechFest",
        organisation: { name: "DDU Gorakhpur University" },
        region: "offline",
        address_with_country_logo: { city: "Gorakhpur", state: "Uttar Pradesh" },
        prizes: [{ cash: 50000 }, { cash: 25000 }],
        regnRequirements: { end_regn_dt: new Date(NOW + 20 * DAY).toISOString() },
        end_date: new Date(NOW + 27 * DAY).toISOString(),
        seo_url: "https://unstop.com/competitions/krevo-1",
        regn_open: 1,
        filters: [{ name: "Engineering Students" }],
        logoUrl2: "https://img/logo.png",
      },
      "competitions",
      NOW
    );
    expect(e).toMatchObject({
      id: "unstop-1",
      source: "Unstop",
      category: "Competition",
      organizer: "DDU Gorakhpur University",
      mode: "offline",
      city: "Gorakhpur",
      state: "Uttar Pradesh",
      prize: "₹75,000",
      url: "https://unstop.com/competitions/krevo-1",
      status: "OPEN",
      tags: ["Engineering Students"],
    });
  });

  it("missing fields don't crash and fall back to sensible values", () => {
    const e = normalizeUnstop({ id: 2, title: "<b>Quiz</b> Night", public_url: "quiz/x-2" }, "quizzes", NOW);
    expect(e.title).toBe("Quiz Night");
    expect(e.url).toBe("https://unstop.com/quiz/x-2");
    expect(e.mode).toBe("online");
    expect(e.prize).toBe("");
  });
});

describe("live events: Devpost and Codeforces", () => {
  it("Devpost hackathon", () => {
    const e = normalizeDevpost(
      {
        id: 9,
        title: "Kiroween 2026",
        open_state: "open",
        displayed_location: { location: "Online" },
        submission_period_dates: "Oct 30 - Dec 04, 2026",
        prize_amount: '$<span data-currency-value>10,000</span>',
        url: "https://kiroween.devpost.com/",
        thumbnail_url: "//cdn/x.png",
        themes: [{ name: "Machine Learning/AI" }],
      },
      NOW
    );
    expect(e).toMatchObject({ source: "Devpost", mode: "online", prize: "$ 10,000", logo: "https://cdn/x.png", status: "OPEN" });
    expect(e.endDate.startsWith("2026-12-0")).toBe(true);
  });

  it("Codeforces contest", () => {
    const start = Math.floor((NOW + 2 * DAY) / 1000);
    const e = normalizeCodeforces({ id: 5, name: "Div. 2 Round", type: "CF", startTimeSeconds: start, durationSeconds: 7200 }, NOW);
    expect(e).toMatchObject({ category: "Coding Contest", url: "https://codeforces.com/contests/5", status: "CLOSING_SOON" });
    expect(e.tags).toEqual(["CF", "2h"]);
  });
});
