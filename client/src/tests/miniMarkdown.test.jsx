import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MiniMarkdown } from "@/utils/miniMarkdown";

const render = (text) => {
  const el = document.createElement("div");
  el.innerHTML = renderToStaticMarkup(<MiniMarkdown text={text} />);
  return el;
};
const links = (el) => [...el.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);

describe("Flux reply formatting", () => {
  it("links inside bold text are clickable (how Gemini writes event names)", () => {
    const el = render("- **[Kiroween 2026](https://kiroween.devpost.com/)** (by Kiro) - Deadline: Dec 4");
    expect(links(el)).toEqual([["Kiroween 2026", "https://kiroween.devpost.com/"]]);
    expect(el.querySelector("strong a")).not.toBeNull();
    expect(el.textContent).not.toContain("](");
  });

  it("links inside italic text are clickable", () => {
    const el = render("*Note: more on [Google Map Search](https://www.google.com/maps/search/hostel+PG/@28.4,77.4,15z) too*");
    expect(links(el)).toEqual([["Google Map Search", "https://www.google.com/maps/search/hostel+PG/@28.4,77.4,15z"]]);
    expect(el.querySelector("em a")).not.toBeNull();
  });

  it("bold inside a link, plain links and bare links still work", () => {
    expect(links(render("[**DevOps**](https://roadmap.sh/devops)"))).toEqual([["DevOps", "https://roadmap.sh/devops"]]);
    expect(links(render("See [docs](https://react.dev/learn)"))).toEqual([["docs", "https://react.dev/learn"]]);
    expect(links(render("Open https://aktu.ac.in now"))).toEqual([["https://aktu.ac.in", "https://aktu.ac.in"]]);
  });

  it("never puts a link inside another link", () => {
    expect(render("[https://a.com](https://b.com)").querySelector("a a")).toBeNull();
  });

  it("unsafe links and raw HTML stay plain text", () => {
    const el = render("**[x](javascript:alert(1))** <img src=x onerror=alert(1)>");
    expect(el.querySelector("a")).toBeNull();
    expect(el.querySelector("img")).toBeNull();
  });
});
