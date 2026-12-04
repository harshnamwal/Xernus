export const INDIAN_STATES_AND_UTS = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

export type IndianStateOrUT = (typeof INDIAN_STATES_AND_UTS)[number];

export const STATE_ALIASES: Record<string, string> = {
  "nct of delhi": "Delhi",
  "new delhi": "Delhi",
  delhi: "Delhi",
  orissa: "Odisha",
  odisha: "Odisha",
  pondicherry: "Puducherry",
  puducherry: "Puducherry",
  chhatisgarh: "Chhattisgarh",
  chhattisgarh: "Chhattisgarh",
  gujrat: "Gujarat",
  gujarat: "Gujarat",
  "jammu & kashmir": "Jammu and Kashmir",
  "j&k": "Jammu and Kashmir",
  "jammu and kashmir": "Jammu and Kashmir",
  "daman & diu": "Dadra and Nagar Haveli and Daman and Diu",
  "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
  "dadra & nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
  "dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
  "andaman & nicobar": "Andaman and Nicobar Islands",
  "andaman & nicobar islands": "Andaman and Nicobar Islands",
  "andaman and nicobar islands": "Andaman and Nicobar Islands",
  uttaranchal: "Uttarakhand",
  uttarakhand: "Uttarakhand",
};

export function normalizeStateName(state: string): string {
  const cleaned = state.trim().replace(/\s+/g, " ");
  const key = cleaned.toLowerCase();
  return STATE_ALIASES[key] ?? cleaned;
}

export const EXAMS = ["JEE_MAIN", "JEE_ADVANCED"] as const;
export type ExamType = (typeof EXAMS)[number];

export const CANDIDATE_CATEGORIES = ["GEN", "EWS", "OBC-NCL", "SC", "ST"] as const;
export type CandidateCategory = (typeof CANDIDATE_CATEGORIES)[number];

export const CANDIDATE_GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export type CandidateGender = (typeof CANDIDATE_GENDERS)[number];

export const INSTITUTE_TYPES = ["IIT", "NIT", "IIIT", "GFTI"] as const;
export type InstituteType = (typeof INSTITUTE_TYPES)[number];

export const QUOTAS = ["AI", "HS", "OS", "GO", "JK", "LA"] as const;
export type QuotaType = (typeof QUOTAS)[number];

export const ROW_GENDERS = ["GN", "F"] as const;
export type RowGender = (typeof ROW_GENDERS)[number];

export const RANK_BASES = ["JEE_MAIN_CRL", "JEE_ADV_AIR"] as const;
export type RankBasis = (typeof RANK_BASES)[number];

export const DEGREES = [
  "BTECH",
  "BARCH",
  "BPLAN",
  "DUAL",
  "INTEGRATED_MTECH",
  "OTHER",
] as const;
export type DegreeType = (typeof DEGREES)[number];

export const DEGREE_LABELS: Record<DegreeType, string> = {
  BTECH: "B.Tech / B.E.",
  BARCH: "B.Arch",
  BPLAN: "B.Plan",
  DUAL: "Dual Degree",
  INTEGRATED_MTECH: "Integrated M.Tech / M.Sc",
  OTHER: "Other UG / BS",
};

export const QUOTA_LABELS: Record<QuotaType, string> = {
  AI: "All India (AI)",
  HS: "Home State (HS)",
  OS: "Other State (OS)",
  GO: "Goa Quota (GO)",
  JK: "Jammu & Kashmir Quota (JK)",
  LA: "Ladakh Quota (LA)",
};

export const SEAT_TYPES = [
  "OPEN",
  "OPEN-PwD",
  "EWS",
  "EWS-PwD",
  "OBC-NCL",
  "OBC-NCL-PwD",
  "SC",
  "SC-PwD",
  "ST",
  "ST-PwD",
] as const;
export type SeatType = (typeof SEAT_TYPES)[number];

/**
 * Goa (`GO`) quota in JoSAA applies to Goa domicile candidates (and historically
 * Daman & Diu / Dadra & Nagar Haveli in NIT Goa's printed GO seat pool).
 */
export const GOA_QUOTA_DOMICILES = new Set<string>([
  "Goa",
]);

export const INSTITUTE_TYPE_ORDER: Record<InstituteType, number> = {
  IIT: 0,
  NIT: 1,
  IIIT: 2,
  GFTI: 3,
};

export const PRESTIGE_BRANCH_TIERS: Record<string, number> = {
  CSE: 0,
  CS: 0,
  CSAI: 0,
  CSDS: 0,
  CSBS: 0,
  IT: 0,
  AI: 0,
  DS: 0,
  SE: 0,
  ECE: 1,
  ETC: 1,
  EE: 2,
  EEE: 2,
  EIE: 2,
  ME: 3,
  PIE: 3,
  AE: 3,
  CE: 4,
};
