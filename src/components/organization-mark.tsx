import { cn } from "@/lib/utils";

/**
 * V2.0.16 Phase 4F: organization identity for pickers and administration.
 * The Monk's crest appears ONLY where the existing verified identity mapping
 * recognises the organization (same rule as `resolveReportBrand`); every other
 * organization gets its initials, and a missing name falls back to the neutral
 * TheLineup "L". Nothing here reads or stores branding data.
 */
export function isMonksOrganization(input: {
  name?: string | null;
  slug?: string | null;
}): boolean {
  const slug = (input.slug ?? "").trim().toLowerCase();
  const name = (input.name ?? "").trim().toLowerCase();
  return slug === "the-monks" || slug === "monks" || name.includes("monk");
}

export function organizationInitials(name?: string | null): string {
  const words = (name ?? "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, "")
    .split(/[\s-]+/)
    .filter(Boolean);
  if (words.length === 0) return "L";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

export function OrganizationMark({
  name,
  slug,
  className,
}: {
  name?: string | null;
  slug?: string | null;
  className?: string;
}) {
  const monks = isMonksOrganization({ name, slug });
  return (
    <span
      aria-hidden="true"
      data-org-mark={monks ? "monks" : "initials"}
      className={cn(
        "grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl text-sm font-semibold",
        monks ? "bg-black" : "bg-inset text-foreground border-border border",
        className,
      )}
    >
      {monks ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/brand/the-monks-logo.svg"
          alt=""
          className="h-6 object-contain"
        />
      ) : (
        organizationInitials(name)
      )}
    </span>
  );
}
