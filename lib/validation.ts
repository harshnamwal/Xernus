import { z } from "zod";
import {
  CANDIDATE_CATEGORIES,
  CANDIDATE_GENDERS,
  DEGREES,
  EXAMS,
  INDIAN_STATES_AND_UTS,
  INSTITUTE_TYPES,
  normalizeStateName,
} from "./categories";

const VALID_STATE_SET = new Set<string>(INDIAN_STATES_AND_UTS);

export const domicileStateSchema = z
  .string()
  .trim()
  .min(2, "Select your domicile state or union territory")
  .transform((val) => normalizeStateName(val))
  .refine((val) => VALID_STATE_SET.has(val), {
    message: "Select a valid Indian State or Union Territory",
  });

export const roundSchema = z.union([
  z.literal("ALL"),
  z.coerce.number().int().min(1, "Round must be 1–6").max(6, "Round must be 1–6"),
]);

export const eligibleInputSchema = z.object({
  exam: z.enum(EXAMS, {
    errorMap: () => ({ message: "Exam must be JEE_MAIN or JEE_ADVANCED" }),
  }),
  rank: z.coerce
    .number({ invalid_type_error: "Enter a valid numeric rank" })
    .int("Rank must be a whole number")
    .min(1, "Rank must be at least 1")
    .max(2500000, "Rank exceeds maximum plausible range"),
  category: z.enum(CANDIDATE_CATEGORIES, {
    errorMap: () => ({ message: "Select a valid category" }),
  }),
  pwd: z.boolean().default(false),
  gender: z.enum(CANDIDATE_GENDERS, {
    errorMap: () => ({ message: "Select a valid gender" }),
  }),
  domicileState: domicileStateSchema,
  year: z.coerce
    .number({ invalid_type_error: "Select a valid counselling year" })
    .int()
    .min(2015, "Year must be 2015 or later")
    .max(new Date().getFullYear() + 1, "Year is out of range"),
  round: roundSchema.default("ALL"),
  instituteTypes: z
    .array(z.enum(INSTITUTE_TYPES))
    .min(1, "Select at least one institute type")
    .default(["IIT", "NIT", "IIIT", "GFTI"]),
  branchCodes: z.array(z.string().trim().min(1).max(24)).optional(),
  degrees: z.array(z.enum(DEGREES)).optional(),
});

export type EligibleValidatedInput = z.infer<typeof eligibleInputSchema>;

function parseCommaOrRepeated(raw: string | string[] | null): string[] | undefined {
  if (raw === null) return undefined;
  const items = Array.isArray(raw) ? raw : [raw];
  const flattened = items
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter(Boolean);
  return flattened.length > 0 ? flattened : undefined;
}

function parseBoolParam(raw: string | null): boolean {
  if (!raw) return false;
  return raw === "true" || raw === "1" || raw === "yes";
}

export function parseEligibleSearchParams(params: URLSearchParams) {
  const instituteTypesRaw = parseCommaOrRepeated(params.getAll("instituteTypes").length > 0 ? params.getAll("instituteTypes") : params.get("instituteTypes"));
  const branchCodesRaw = parseCommaOrRepeated(params.getAll("branchCodes").length > 0 ? params.getAll("branchCodes") : params.get("branchCodes"));
  const degreesRaw = parseCommaOrRepeated(params.getAll("degrees").length > 0 ? params.getAll("degrees") : params.get("degrees"));

  const roundParam = params.get("round");
  const roundValue = !roundParam || roundParam.toUpperCase() === "ALL" ? "ALL" : roundParam;

  return {
    exam: params.get("exam") ?? undefined,
    rank: params.get("rank") ?? undefined,
    category: params.get("category") ?? undefined,
    pwd: parseBoolParam(params.get("pwd")),
    gender: params.get("gender") ?? undefined,
    domicileState: params.get("domicileState") ?? undefined,
    year: params.get("year") ?? undefined,
    round: roundValue,
    instituteTypes: instituteTypesRaw ?? ["IIT", "NIT", "IIIT", "GFTI"],
    branchCodes: branchCodesRaw,
    degrees: degreesRaw,
  };
}

export const institutesQuerySchema = z.object({
  type: z.enum(INSTITUTE_TYPES).optional(),
  state: z.string().trim().max(80).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const collegeDetailQuerySchema = z.object({
  year: z.coerce.number().int().min(2015).max(new Date().getFullYear() + 1).optional(),
  round: z.coerce.number().int().min(1).max(6).optional(),
});

export const eligiblePaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(1000),
});
