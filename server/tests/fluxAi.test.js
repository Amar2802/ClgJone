import { askFlux, FluxNotConfiguredError } from "../services/fluxAiService.js";
import { findRoadmap, findDocs, shapeHostels } from "../services/fluxTools.js";
import { checkRateLimit, _resetAiRateLimit } from "../routes/aiRoutes.js";

const jsonResponse = (status, body) => ({ ok: status < 400, status, json: async () => body });

describe("Flux AI conversation", () => {
  it("runs a tool and returns the final answer", async () => {
    const calls = [];
    const fetchImpl = async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push({ url, body, headers: opts.headers });
      if (calls.length === 1) {
        return jsonResponse(200, {
          candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "get_roadmap", args: { topic: "dsa" }, id: "c1" } }] } }],
        });
      }
      return jsonResponse(200, { candidates: [{ content: { role: "model", parts: [{ text: "Here is the DSA roadmap." }] } }] });
    };

    const out = await askFlux([{ role: "user", text: "DSA roadmap please" }], {}, { fetchImpl, key: "test-key" });
    expect(out.reply).toBe("Here is the DSA roadmap.");
    expect(out.toolsUsed).toEqual(["get_roadmap"]);
    // key goes in the header, never in the URL
    expect(calls[0].headers["x-goog-api-key"]).toBe("test-key");
    expect(calls[0].url).not.toContain("test-key");
    expect(calls[0].body.tools[0].functionDeclarations.length).toBe(5);
    // second call carries the tool result back with the same id, as a user turn
    const last = calls[1].body.contents.at(-1);
    expect(last.role).toBe("user");
    expect(last.parts[0].functionResponse).toMatchObject({ name: "get_roadmap", id: "c1" });
    expect(last.parts[0].functionResponse.response.result.roadmap).toBe("https://roadmap.sh/datastructures-and-algorithms");
  });

  it("falls back to the next model if one is unavailable", async () => {
    const models = [];
    const fetchImpl = async (url) => {
      models.push(url.split("/models/")[1].split(":")[0]);
      if (models.length === 1) return jsonResponse(404, { error: { message: "model not found" } });
      return jsonResponse(200, { candidates: [{ content: { parts: [{ text: "ok" }] } }] });
    };
    const out = await askFlux([{ role: "user", text: "hi" }], {}, { fetchImpl, key: "k" });
    expect(out.reply).toBe("ok");
    expect(models.length).toBe(2);
    expect(models[0]).not.toBe(models[1]);
  });

  it("says clearly when no key is set", async () => {
    await expect(askFlux([{ role: "user", text: "hi" }], {}, { key: "" })).rejects.toBeInstanceOf(FluxNotConfiguredError);
  });

  it("keeps only recent history and maps roles", async () => {
    let sent;
    const fetchImpl = async (url, opts) => {
      sent = JSON.parse(opts.body);
      return jsonResponse(200, { candidates: [{ content: { parts: [{ text: "ok" }] } }] });
    };
    const history = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "flux" : "user", text: `m${i}` }));
    history.push({ role: "user", text: "latest" });
    await askFlux(history, {}, { fetchImpl, key: "k" });
    expect(sent.contents.length).toBe(12);
    expect(sent.contents.at(-1)).toEqual({ role: "user", parts: [{ text: "latest" }] });
    expect(sent.contents.some((c) => c.role === "model")).toBe(true);
  });
});

describe("Flux tools", () => {
  it("roadmaps and docs", () => {
    expect(findRoadmap({ topic: "Flutter" }).roadmap).toBe("https://roadmap.sh/flutter");
    expect(findRoadmap({ topic: "I want to become a data scientist" }).roadmap).toBe("https://roadmap.sh/ai-data-scientist");
    expect(findRoadmap({ topic: "underwater basket weaving" }).found).toBe(false);
    expect(findDocs({ technology: "ReactJS" }).url).toBe("https://react.dev/learn");
    expect(findDocs({ technology: "cobol" }).found).toBe(false);
  });

  it("hostel results: named places only, nearest first, no paths", () => {
    const origin = { lat: 28.46, lon: 77.46 };
    const list = shapeHostels(
      [
        { lat: 28.47, lon: 77.46, tags: { name: "Far Hostel", tourism: "hostel" } },
        { lat: 28.461, lon: 77.46, tags: { name: "Near PG", amenity: "dormitory" } },
        { lat: 28.462, lon: 77.46, tags: { name: "Path to hostel mess", highway: "footway" } },
        { lat: 28.463, lon: 77.46, tags: {} },
      ],
      origin
    );
    expect(list.map((h) => h.name)).toEqual(["Near PG", "Far Hostel"]);
    expect(list[0].mapLink).toContain("google.com/maps");
  });

  it("rate limit: 15 questions per 5 minutes per student", () => {
    _resetAiRateLimit();
    const now = Date.now();
    for (let i = 0; i < 15; i++) expect(checkRateLimit("u1", now)).toBe(0);
    expect(checkRateLimit("u1", now)).toBeGreaterThan(0);
    expect(checkRateLimit("u2", now)).toBe(0);
    expect(checkRateLimit("u1", now + 5 * 60 * 1000 + 1)).toBe(0);
  });
});
