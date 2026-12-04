import { CheckCircle2, CircleDot, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { BucketType } from "@/lib/eligibility";
import type { InstituteType, QuotaType } from "@/lib/categories";

export function BucketBadge({ bucket }: { bucket: BucketType }) {
  if (bucket === "LIKELY") {
    return (
      <Badge variant="likely" aria-label="Bucket: Likely">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Likely</span>
      </Badge>
    );
  }
  if (bucket === "POSSIBLE") {
    return (
      <Badge variant="possible" aria-label="Bucket: Possible">
        <CircleDot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Possible</span>
      </Badge>
    );
  }
  return (
    <Badge variant="reach" aria-label="Bucket: Reach">
      <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Reach</span>
    </Badge>
  );
}

export function InstituteTypeBadge({ type }: { type: InstituteType }) {
  const variant =
    type === "IIT"
      ? "iit"
      : type === "NIT"
        ? "nit"
        : type === "IIIT"
          ? "iiit"
          : "gfti";
  return <Badge variant={variant}>{type}</Badge>;
}

export function QuotaBadge({ quota }: { quota: QuotaType }) {
  const labelMap: Record<QuotaType, string> = {
    AI: "AI · All India",
    HS: "HS · Home State",
    OS: "OS · Other State",
    GO: "GO · Goa",
    JK: "JK · J&K",
    LA: "LA · Ladakh",
  };
  return (
    <Badge
      variant={quota === "HS" ? "yellow" : "default"}
      title={labelMap[quota]}
    >
      {quota}
    </Badge>
  );
}
