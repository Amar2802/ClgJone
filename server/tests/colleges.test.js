import { searchColleges, _setIndexForTests } from "../services/collegesService.js";

beforeAll(() =>
  _setIndexForTests([
    { id: "C-1", n: "G L Bajaj Institute of Management", d: "Gautam Buddha Nagar", s: "Uttar Pradesh", t: "C", a: "GLBIM" },
    { id: "C-2", n: "Greater Noida Institute of Technology", d: "Gautam Buddha Nagar", s: "Uttar Pradesh", t: "C", a: "GNIT" },
    { id: "U-1", n: "Lovely Professional University", d: "Kapurthala", s: "Punjab", t: "U", a: "LPU" },
    { id: "C-3", n: "Govt College Jabalpur", d: "Jabalpur", s: "Madhya Pradesh", t: "C", a: "GCJ" },
  ])
);

describe("college search", () => {
  it("finds by short form, joined initials and city nickname", () => {
    expect(searchColleges("gnit")[0].name).toBe("Greater Noida Institute of Technology");
    expect(searchColleges("gl bajaj")[0].id).toBe("C-1");
    expect(searchColleges("noida").map((r) => r.id).sort()).toEqual(["C-1", "C-2"]);
  });
  it("does not match letters inside other words", () => {
    expect(searchColleges("lpu").map((r) => r.id)).toEqual(["U-1"]);
  });
  it("filters by state and returns public fields only", () => {
    const [r] = searchColleges("university", { state: "Punjab" });
    expect(r).toEqual({ id: "U-1", name: "Lovely Professional University", district: "Kapurthala", state: "Punjab", type: "University" });
    expect(searchColleges("")).toEqual([]);
  });
});

describe("state of a place", () => {
  it("district, nickname and college name", async () => {
    const { stateOf } = await import("../services/collegesService.js");
    expect(stateOf("Kapurthala")).toBe("Punjab");
    expect(stateOf("NH-24, Noida")).toBe("Uttar Pradesh");
    expect(stateOf("Lovely Professional University")).toBe("Punjab");
    expect(stateOf("")).toBe(null);
  });
});
