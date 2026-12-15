"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { updateProject } from "@/lib/api/projects";
import { useAuth } from "@/context/AuthContext";
import { can } from "@/lib/auth/permissions";
import type { Project } from "@/types/project";
import { formatMoneyInput, parseMoneyInput } from "@/lib/utils/parse-money-input";
import { MAX_BUDGET } from "@/lib/numeric-bounds";
import { formatEUR } from "@/lib/utils/formatters";

interface EditProjectDialogProps {
  project: Project | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Awaited before close so the caller's refetch (or local-state update)
  // has a chance to fail loudly rather than silently after the dialog goes.
  onUpdated?: (project: Project) => void | Promise<void>;
}

/**
 * The name field only holds a label the user chose: a project that is labelled
 * by its address (the backend's fallback for a blank name, cut to the 255-char
 * name column) opens with an empty name field, and stays address-labelled when
 * saved blank.
 */
function customLabel(project: Project): string {
  const addressLabel = (project.address ?? "").slice(0, 255);
  return addressLabel && project.name === addressLabel ? "" : project.name;
}

export function EditProjectDialog({
  project,
  open,
  onOpenChange,
  onUpdated,
}: EditProjectDialogProps) {
  const t = useTranslations("projects");
  const { user } = useAuth();
  // Financing side: without `project:view_budget` the backend both withholds
  // the figure and refuses a PUT that carries it, so the fields are hidden AND
  // left out of the payload — otherwise a plain rename would come back 403.
  const canViewBudget = can("project:view_budget", user?.permissions, project?.my_permissions);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const locale = useLocale();
  const [budget, setBudget] = useState("");
  const [budgetSource, setBudgetSource] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);

  // Sync state from project when dialog opens or when a different project is loaded.
  // Using project?.id (not the object reference) prevents re-syncing on identity churn.
  useEffect(() => {
    if (open && project) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName(customLabel(project));
      setAddress(project.address ?? "");
      // In the viewer's notation ("12500,50" in French), never "12500.5".
      setBudget(formatMoneyInput(project.budget, locale, { minDecimals: 2, maxDecimals: 2 }));
      setBudgetSource(project.budget_source ?? "");
      setError(null);
      setAddressError(null);
      setIsSubmitting(false);
    }
  }, [project?.id, open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) return null;

  const handleClose = (isOpen: boolean) => {
    if (!isOpen && !isSubmitting) {
      onOpenChange(false);
    } else if (isOpen) {
      onOpenChange(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    const trimmedBudgetStr = budget.trim();
    const trimmedBudgetSource = budgetSource.trim();

    if (!trimmedAddress) {
      setAddressError(t("editProjectAddressRequired"));
      setError(null);
      return;
    }

    // Resolve budget: empty string → null (clear); non-empty → parse
    let budgetValue: number | null | undefined;
    if (trimmedBudgetStr === "") {
      budgetValue = null;
    } else {
      const parsed = parseMoneyInput(trimmedBudgetStr);
      if (parsed === null) {
        setError(t("budgetInvalid"));
        return;
      }
      if (Math.abs(parsed) > MAX_BUDGET) {
        setError(t("budgetTooLarge", { max: formatEUR(MAX_BUDGET) }));
        return;
      }
      budgetValue = parsed;
    }

    const budgetSourceValue = trimmedBudgetSource || null;

    // A blank name tells the backend to label the project by its address.
    const payload = {
      name: trimmedName,
      address: trimmedAddress,
      ...(canViewBudget ? { budget: budgetValue, budget_source: budgetSourceValue } : {}),
    };

    // No-op: close without API call if nothing changed
    const existingBudget = project.budget ?? null;
    const existingBudgetSource = project.budget_source ?? null;
    const budgetUnchanged =
      !canViewBudget ||
      (payload.budget === existingBudget && payload.budget_source === existingBudgetSource);
    if (
      payload.name === customLabel(project) &&
      payload.address === (project.address ?? "") &&
      budgetUnchanged
    ) {
      onOpenChange(false);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setAddressError(null);
    try {
      const updated = await updateProject(project.id, payload);
      // Wait for caller-side reconciliation (e.g. refetch) BEFORE we close,
      // so a refetch failure surfaces while the dialog is still up.
      await onUpdated?.(updated);
      onOpenChange(false);
    } catch {
      setError(t("editProjectError"));
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("editProjectTitle")}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-project-address">{t("projectAddress")}</Label>
            <Input
              id="edit-project-address"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setAddressError(null);
              }}
              placeholder={t("projectAddressPlaceholder")}
              maxLength={500}
              autoFocus
              aria-invalid={addressError ? true : undefined}
              aria-describedby={addressError ? "edit-project-address-error" : undefined}
              disabled={isSubmitting}
            />
            {addressError && (
              <p id="edit-project-address-error" role="alert" className="text-sm text-destructive">
                {addressError}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-project-name">{t("projectNameOptional")}</Label>
            <Input
              id="edit-project-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("projectNamePlaceholder")}
              maxLength={255}
              disabled={isSubmitting}
            />
          </div>

          {canViewBudget && (
            <>
              <div className="space-y-2">
                <Label htmlFor="edit-project-budget">{t("budgetLabel")}</Label>
                <Input
                  id="edit-project-budget"
                  inputMode="decimal"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="0"
                  disabled={isSubmitting}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-project-budget-source">
                  {t("budgetSourceLabelOptional")}
                </Label>
                <Input
                  id="edit-project-budget-source"
                  value={budgetSource}
                  onChange={(e) => setBudgetSource(e.target.value)}
                  placeholder={t("budgetSourcePlaceholder")}
                  maxLength={120}
                  disabled={isSubmitting}
                />
              </div>
            </>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => handleClose(false)}
              disabled={isSubmitting}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("saving")}
                </>
              ) : (
                t("save")
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
