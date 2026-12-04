"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowRight, HelpCircle, RotateCcw } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CANDIDATE_CATEGORIES,
  CANDIDATE_GENDERS,
  DEGREE_LABELS,
  DEGREES,
  INDIAN_STATES_AND_UTS,
  INSTITUTE_TYPES,
  type DegreeType,
  type InstituteType,
} from "@/lib/categories";
import { eligibleInputSchema } from "@/lib/validation";
import { cn } from "@/lib/utils";
import en from "@/messages/en.json";

const formSchema = eligibleInputSchema.extend({
  rank: z.coerce
    .number({ invalid_type_error: "Enter your numeric rank (minimum 1)" })
    .int("Rank must be a whole number")
    .min(1, "Rank must be at least 1")
    .max(2500000, "Rank exceeds valid range"),
});

type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

type RankPredictorFormProps = {
  availableYears: number[];
  availableRounds: number[];
  initialValues?: Partial<FormInput>;
};

export function RankPredictorForm({
  availableYears,
  availableRounds,
  initialValues,
}: RankPredictorFormProps) {
  const router = useRouter();
  const [showPercentileHint, setShowPercentileHint] = React.useState(false);

  const defaultYear =
    initialValues?.year ?? (availableYears[0] ?? new Date().getFullYear());

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    mode: "onBlur",
    defaultValues: {
      exam: initialValues?.exam ?? "JEE_MAIN",
      rank: initialValues?.rank ?? undefined,
      category: initialValues?.category ?? "GEN",
      pwd: initialValues?.pwd ?? false,
      gender: initialValues?.gender ?? "MALE",
      domicileState: initialValues?.domicileState ?? "Haryana",
      year: defaultYear,
      round: initialValues?.round ?? "ALL",
      instituteTypes: initialValues?.instituteTypes ?? ["NIT", "IIIT", "GFTI", "IIT"],
      degrees: initialValues?.degrees ?? [],
    },
  });

  const selectedExam = watch("exam");
  const selectedInstTypes = watch("instituteTypes") ?? [];
  const selectedDegrees = watch("degrees") ?? [];
  const selectedPwd = watch("pwd");

  const toggleInstType = (t: InstituteType) => {
    const next = selectedInstTypes.includes(t)
      ? selectedInstTypes.filter((x) => x !== t)
      : [...selectedInstTypes, t];
    setValue("instituteTypes", next, { shouldValidate: true });
  };

  const toggleDegree = (d: DegreeType) => {
    const next = selectedDegrees.includes(d)
      ? selectedDegrees.filter((x) => x !== d)
      : [...selectedDegrees, d];
    setValue("degrees", next, { shouldValidate: true });
  };

  const onSubmit: SubmitHandler<FormOutput> = (parsed) => {
    const params = new URLSearchParams();
    params.set("exam", parsed.exam);
    params.set("rank", String(parsed.rank));
    params.set("category", parsed.category);
    params.set("pwd", parsed.pwd ? "true" : "false");
    params.set("gender", parsed.gender);
    params.set("domicileState", parsed.domicileState);
    params.set("year", String(parsed.year));
    params.set("round", String(parsed.round));
    params.set("instituteTypes", parsed.instituteTypes.join(","));
    if (parsed.degrees && parsed.degrees.length > 0) {
      params.set("degrees", parsed.degrees.join(","));
    }
    router.push(`/results?${params.toString()}`);
  };

  const rankLabel =
    selectedExam === "JEE_ADVANCED"
      ? en.form.rankLabelAdvanced
      : en.form.rankLabelMain;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="nb-card-lg bg-[var(--surface)] overflow-hidden"
    >
      {/* Card Header Strip (Jellykit yellow tactile accent) */}
      <div className="nb-stripe-yellow px-5 py-3.5 border-b-2 border-[var(--ink)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-block px-2 py-0.5 rounded-[4px] border-2 border-[#141413] bg-[var(--surface)] text-[var(--ink)] font-mono text-[10px] font-black uppercase tracking-wider">
            STEP 1 · ENTER RANK
          </span>
          <h2 className="text-base font-black uppercase tracking-tight text-[#141413]">
            {en.form.title}
          </h2>
        </div>
        <span className="font-mono text-[11px] font-bold text-[#141413]">
          INSTANT · NO LOGIN
        </span>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Qualifying Exam Toggle */}
        <div className="space-y-2">
          <Label id="exam-group-label">{en.form.examLabel}</Label>
          <Controller
            control={control}
            name="exam"
            render={({ field }) => (
              <div
                role="radiogroup"
                aria-labelledby="exam-group-label"
                className="grid grid-cols-2 gap-2.5"
              >
                {[
                  { value: "JEE_MAIN" as const, label: en.form.examMain, sub: "NIT · IIIT · GFTI" },
                  { value: "JEE_ADVANCED" as const, label: en.form.examAdvanced, sub: "23 IITs" },
                ].map((opt) => {
                  const active = field.value === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => field.onChange(opt.value)}
                      className={cn(
                        "nb-press px-3 py-2.5 text-left cursor-pointer",
                        active
                          ? "bg-[var(--ink)] text-[var(--paper)]"
                          : "bg-[var(--field)] text-[var(--ink)] hover:bg-[var(--hover)]"
                      )}
                    >
                      <div className="text-sm font-black">{opt.label}</div>
                      <div
                        className={cn(
                          "font-mono text-[11px]",
                          active ? "opacity-85" : "text-[var(--ink-3)]"
                        )}
                      >
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          />
        </div>

        {/* Rank Input + Dynamic CRL/AIR Label */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="rank-input">{rankLabel}</Label>
            <button
              type="button"
              onClick={() => setShowPercentileHint((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-bold underline decoration-dotted underline-offset-4 text-[var(--ink-2)] cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{en.form.percentileToggle}</span>
            </button>
          </div>
          <Input
            id="rank-input"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            placeholder={en.form.rankPlaceholder}
            aria-invalid={Boolean(errors.rank)}
            aria-describedby={errors.rank ? "rank-error" : undefined}
            className="h-11 text-base font-mono font-bold"
            {...register("rank")}
          />
          {errors.rank ? (
            <p
              id="rank-error"
              role="alert"
              className="flex items-center gap-1.5 text-xs font-bold text-[var(--danger)]"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.rank.message}</span>
            </p>
          ) : null}

          {showPercentileHint ? (
            <div className="rounded-[6px] border-2 border-[var(--ink)] bg-[var(--possible-bg)] text-[var(--possible-fg)] p-3 text-xs font-semibold space-y-1">
              <p className="font-black uppercase tracking-wider text-[11px]">
                Official CRL Required — No Percentile Guessing
              </p>
              <p>{en.form.percentileNote}</p>
            </div>
          ) : null}
        </div>

        {/* Category + PwD Row */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-8 space-y-2">
            <Label htmlFor="category-select">{en.form.categoryLabel}</Label>
            <select
              id="category-select"
              className="nb-field h-10 w-full px-3 text-sm font-bold cursor-pointer"
              aria-invalid={Boolean(errors.category)}
              {...register("category")}
            >
              {CANDIDATE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === "GEN" ? "GEN (General / Unreserved)" : cat}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4 space-y-2">
            <Label id="pwd-label" title={en.form.pwdLabel}>
              PwD Status
            </Label>
            <button
              type="button"
              role="switch"
              aria-labelledby="pwd-label"
              aria-checked={Boolean(selectedPwd)}
              onClick={() => setValue("pwd", !selectedPwd, { shouldValidate: true })}
              className={cn(
                "nb-press w-full h-10 px-3 flex items-center justify-between text-sm font-bold cursor-pointer",
                selectedPwd
                  ? "bg-[var(--yellow)] text-[#141413]"
                  : "bg-[var(--field)] text-[var(--ink)]"
              )}
            >
              <span>{selectedPwd ? "Yes (PwD)" : "No"}</span>
              <span className="font-mono text-xs">{selectedPwd ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>

        {/* Gender + Domicile State */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-5 space-y-2">
            <Label htmlFor="gender-select">{en.form.genderLabel}</Label>
            <select
              id="gender-select"
              className="nb-field h-10 w-full px-3 text-sm font-bold cursor-pointer"
              {...register("gender")}
            >
              {CANDIDATE_GENDERS.map((g) => (
                <option key={g} value={g}>
                  {g === "MALE" ? "Male" : g === "FEMALE" ? "Female" : "Other"}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-7 space-y-2">
            <Label htmlFor="domicile-select">{en.form.domicileLabel}</Label>
            <select
              id="domicile-select"
              className="nb-field h-10 w-full px-3 text-sm font-bold cursor-pointer"
              aria-invalid={Boolean(errors.domicileState)}
              aria-describedby={errors.domicileState ? "domicile-error" : undefined}
              {...register("domicileState")}
            >
              {INDIAN_STATES_AND_UTS.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </select>
            {errors.domicileState ? (
              <p id="domicile-error" role="alert" className="text-xs font-bold text-[var(--danger)]">
                {errors.domicileState.message}
              </p>
            ) : null}
          </div>
        </div>

        {/* Year + Round */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="year-select">{en.form.yearLabel}</Label>
            <select
              id="year-select"
              className="nb-field h-10 w-full px-3 text-sm font-bold font-mono cursor-pointer"
              {...register("year")}
            >
              {(availableYears.length > 0 ? availableYears : [2026, 2025, 2024]).map((yr) => (
                <option key={yr} value={yr}>
                  JoSAA {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="round-select">{en.form.roundLabel}</Label>
            <select
              id="round-select"
              className="nb-field h-10 w-full px-3 text-sm font-bold font-mono cursor-pointer"
              {...register("round")}
            >
              <option value="ALL">{en.form.roundAll}</option>
              {(availableRounds.length > 0 ? availableRounds : [1, 2, 3, 4, 5, 6]).map((rnd) => (
                <option key={rnd} value={rnd}>
                  Round {rnd}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Institute Types Checkboxes */}
        <div className="space-y-2">
          <Label>{en.form.instituteTypesLabel}</Label>
          <div className="flex flex-wrap gap-2">
            {INSTITUTE_TYPES.map((t) => {
              const checked = selectedInstTypes.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleInstType(t)}
                  className={cn(
                    "nb-press px-3 py-1.5 font-mono text-xs font-black uppercase cursor-pointer",
                    checked
                      ? "bg-[var(--mint)] text-[#141413]"
                      : "bg-[var(--field)] text-[var(--ink-2)]"
                  )}
                >
                  {checked ? "✓ " : ""}
                  {t}
                </button>
              );
            })}
          </div>
          {errors.instituteTypes ? (
            <p role="alert" className="text-xs font-bold text-[var(--danger)]">
              {errors.instituteTypes.message}
            </p>
          ) : null}
        </div>

        {/* Optional Degree Filter */}
        <div className="space-y-2">
          <Label>{en.form.degreesLabel}</Label>
          <div className="flex flex-wrap gap-1.5">
            {DEGREES.map((d) => {
              const checked = selectedDegrees.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleDegree(d)}
                  className={cn(
                    "nb-press px-2.5 py-1 text-xs font-bold cursor-pointer",
                    checked
                      ? "bg-[var(--yellow)] text-[#141413]"
                      : "bg-[var(--field)] text-[var(--ink-2)]"
                  )}
                >
                  {DEGREE_LABELS[d]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Submit & Reset */}
        <div className="pt-2 flex flex-col sm:flex-row gap-3">
          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="flex-1 text-base font-black uppercase tracking-wide"
          >
            <span>{en.form.submit}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={() => reset()}
            className="sm:w-auto"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{en.form.reset}</span>
          </Button>
        </div>
      </div>
    </form>
  );
}
