import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * V2.0.16 Phase 3: pins the ONE token set and the Review 2 accessibility
 * corrections. Source-level (it parses globals.css), so a token edit that
 * breaks contrast fails here before it reaches a browser. Real-device and
 * screen-reader checks are still Phase 5; this does not claim formal WCAG
 * conformance.
 */
const css = fs.readFileSync(
  path.join(import.meta.dirname, "globals.css"),
  "utf8",
);

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no block ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("\n}", open);
  const body = css.slice(open + 1, close);
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g))
    vars[m[1]!] = m[2]!.trim();
  return vars;
}

const dark = block(":root {");
const light = { ...dark, ...block(':root[data-theme="light"]') };

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const themes = { light, dark } as const;

describe.each(Object.entries(themes))("%s theme tokens", (_name, t) => {
  const surfaces = ["--background", "--card", "--inset", "--surface"] as const;

  it("uses solid hex for every colour the contrast checks need", () => {
    for (const key of [
      ...surfaces,
      "--foreground",
      "--muted-foreground",
      "--primary",
      "--primary-foreground",
      "--input",
      "--ring",
    ])
      expect(t[key], key).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("body text is at least 4.5:1 on every surface", () => {
    for (const s of surfaces)
      expect(ratio(t["--foreground"]!, t[s]!), s).toBeGreaterThanOrEqual(4.5);
  });

  it("muted text is at least 4.5:1 on canvas, card and inset", () => {
    for (const s of ["--background", "--card", "--inset"] as const)
      expect(ratio(t["--muted-foreground"]!, t[s]!), s).toBeGreaterThanOrEqual(
        4.5,
      );
  });

  it("control borders (--input) are at least 3:1 on canvas, card, inset and surface (correction #1)", () => {
    for (const s of surfaces)
      expect(ratio(t["--input"]!, t[s]!), s).toBeGreaterThanOrEqual(3);
  });

  it("primary button text is at least 4.5:1 on the primary fill", () => {
    expect(
      ratio(t["--primary-foreground"]!, t["--primary"]!),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("the focus ring is visible (>= 3:1) on canvas and card", () => {
    for (const s of ["--background", "--card"] as const)
      expect(ratio(t["--ring"]!, t[s]!), s).toBeGreaterThanOrEqual(3);
  });
});

describe("approved Review 1 palette", () => {
  it("carries the approved canvas / surface / ink / accent values", () => {
    expect(light["--background"]).toBe("#f3f0e9");
    expect(light["--card"]).toBe("#fffdf9");
    expect(light["--foreground"]).toBe("#1d1915");
    expect(light["--primary"]).toBe("#9a4607");
    expect(dark["--background"]).toBe("#100f0d");
    expect(dark["--card"]).toBe("#191714");
    expect(dark["--foreground"]).toBe("#f3eee5");
    expect(dark["--primary"]).toBe("#f2a65a");
  });

  it("defines the radius scale and keeps the server accent colours unchanged", () => {
    expect([
      dark["--r-cell"],
      dark["--r-control"],
      dark["--r-table"],
      dark["--r-panel"],
      dark["--r-dialog"],
    ]).toEqual(["8px", "9px", "11px", "14px", "16px"]);
    expect(dark["--server-one"]).toBe("#f2a65a");
    expect(light["--server-two"]).toBe("#0369a1");
  });
});

describe("border colour utilities", () => {
  it("keeps the default hairline colour in the base layer so utilities such as border-input can win", () => {
    expect(css).toMatch(
      /@layer base\s*\{\s*\*\s*\{\s*border-color:\s*var\(--border\);/,
    );
    expect(css).not.toMatch(/\n\*\s*\{\s*border-color/);
  });
});

describe("Geist font loading", () => {
  const fonts = path.join(import.meta.dirname, "fonts");
  it.each(["Geist-Variable.woff2", "GeistMono-Variable.woff2"])(
    "%s is a real WOFF2 file",
    (file) => {
      const bytes = fs.readFileSync(path.join(fonts, file));
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("wOF2");
      expect(bytes.readUInt32BE(8)).toBe(bytes.length);
    },
  );

  it("ships the SIL OFL license beside the fonts", () => {
    const license = fs.readFileSync(
      path.join(fonts, "OFL-LICENSE.txt"),
      "utf8",
    );
    expect(license).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
  });

  it("loads both families through next/font/local and exposes the CSS variables", () => {
    const layout = fs.readFileSync(
      path.join(import.meta.dirname, "layout.tsx"),
      "utf8",
    );
    expect(layout).toMatch(/from "next\/font\/local"/);
    expect(layout).toMatch(/--font-geist-sans/);
    expect(layout).toMatch(/--font-geist-mono/);
    expect(css).toMatch(/font-family:\s*var\(--font-geist-sans\)/);
  });

  it("never requests a font from a third party", () => {
    expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic|use\.typekit/);
  });
});
