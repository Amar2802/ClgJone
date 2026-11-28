import { askFlux, FluxBusyError } from "../services/fluxAiService.js";

const jsonResponse = (status, body) => ({ ok: status < 400, status, json: async () => body });
const answer = (text) => jsonResponse(200, { candidates: [{ content: { role: "model", parts: [{ text }] } }] });
const toolCall = (name, args, id = "c1") =>
  jsonResponse(200, { candidates: [{ content: { role: "model", parts: [{ functionCall: { name, args, id } }] } }] });
const never = () => new Promise(() => {});
const modelOf = (url) => url.split("/models/")[1].split(":")[0];
const ask = (opts) => askFlux([{ role: "user", text: "hi" }], {}, { key: "k", ...opts });

describe("Flux never leaves a student waiting", () => {
  it("switches to the backup model when Gemini stalls", async () => {
    const models = [];
    let aborted = false;
    const fetchImpl = (url, opts) => {
      models.push(modelOf(url));
      if (models.length === 1) {
        opts.signal.addEventListener("abort", () => (aborted = true));
        return never();
      }
      return Promise.resolve(answer("from backup"));
    };
    const out = await ask({ fetchImpl, callTimeoutMs: 50, totalMs: 2000 });
    expect(out.reply).toBe("from backup");
    expect(models).toEqual(["gemini-3.5-flash-lite", "gemini-3.6-flash"]);
    expect(aborted).toBe(true);
  });

  it("also times out when the reply body stalls after the headers", async () => {
    let n = 0;
    const fetchImpl = async () => (++n === 1 ? { ok: true, status: 200, json: never } : answer("ok"));
    expect((await ask({ fetchImpl, callTimeoutMs: 50, totalMs: 2000 })).reply).toBe("ok");
  });

  it("gives up with a clear 'busy' error inside the total limit", async () => {
    const t0 = Date.now();
    await expect(ask({ fetchImpl: never, callTimeoutMs: 100, totalMs: 250 })).rejects.toBeInstanceOf(FluxBusyError);
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it("tries the next model after a network drop or an overloaded server", async () => {
    let n = 0;
    const fetchImpl = async () => {
      n += 1;
      if (n === 1) throw new TypeError("fetch failed");
      if (n === 2) return jsonResponse(503, { error: { message: "overloaded" } });
      return answer("third try");
    };
    expect((await ask({ fetchImpl })).reply).toBe("third try");
  });

  it("does not repeat a finished lookup when it switches model", async () => {
    let lookups = 0;
    let n = 0;
    const toolRunner = async () => {
      lookups += 1;
      return { hostels: ["A"] };
    };
    const fetchImpl = () => {
      n += 1;
      if (n === 1) return Promise.resolve(toolCall("find_nearby_hostels", { place: "X" }));
      if (n === 2) return never(); // stalls while writing the answer
      if (n === 3) return Promise.resolve(toolCall("find_nearby_hostels", { place: "X" }, "c2"));
      return Promise.resolve(answer("done"));
    };
    const out = await ask({ fetchImpl, toolRunner, callTimeoutMs: 50, totalMs: 20000 });
    expect(out.reply).toBe("done");
    expect(lookups).toBe(1);
  });

  it("a stuck lookup is cut off and Flux still answers", async () => {
    let sentBack;
    let n = 0;
    const fetchImpl = async (url, opts) => {
      n += 1;
      if (n === 1) return toolCall("find_nearby_hostels", {});
      sentBack = JSON.parse(opts.body).contents.at(-1).parts[0].functionResponse.response.result;
      return answer("try again later");
    };
    const out = await ask({ fetchImpl, toolRunner: never, toolTimeoutMs: 50 });
    expect(out.reply).toBe("try again later");
    expect(sentBack.error).toMatch(/too long/);
  });

  it("a real error (bad key) is not hidden as 'busy'", async () => {
    let n = 0;
    const fetchImpl = async () => {
      n += 1;
      return jsonResponse(403, { error: { message: "API key not valid" } });
    };
    await expect(ask({ fetchImpl })).rejects.toMatchObject({ status: 403 });
    expect(n).toBe(1);
  });
});
