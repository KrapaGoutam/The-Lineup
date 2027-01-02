import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  OrganizationMark,
  isMonksOrganization,
  organizationInitials,
} from "./organization-mark";

describe("OrganizationMark", () => {
  it("uses the Monk's crest only for the verified Monk's mapping", () => {
    expect(isMonksOrganization({ slug: "the-monks" })).toBe(true);
    expect(isMonksOrganization({ name: "The Monk's Webster" })).toBe(true);
    expect(
      isMonksOrganization({ name: "Liquor Tap", slug: "liquor-tap" }),
    ).toBe(false);
    const { container } = render(<OrganizationMark name="Liquor Tap" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("LT");
  });
  it("derives stable initials and a neutral fallback", () => {
    expect(organizationInitials("River Oaks")).toBe("RO");
    expect(organizationInitials("Cantina")).toBe("CA");
    expect(organizationInitials("")).toBe("L");
    expect(organizationInitials(null)).toBe("L");
  });
});
