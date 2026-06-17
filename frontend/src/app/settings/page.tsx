"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Save } from "lucide-react";

import { PageHeader } from "@/components/shared/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createScenarioProfile } from "@/lib/api";
import type { BuildingType, ScenarioProfileInput } from "@/lib/types";
import { useScenarioStore } from "@/store/useScenarioStore";

const DEFAULT_PROFILE: ScenarioProfileInput = {
  name: "Karachi Clinic - Summer 2026",
  building_type: "commercial",
  floor_area_m2: 120,
  max_ac_units: 3,
  ac_power_kw: 1.5,
  comfort_min_c: 22,
  comfort_max_c: 26,
  has_solar: true,
  solar_capacity_kw: 3,
  has_battery: true,
  battery_capacity_kwh: 7,
};

export default function SettingsPage() {
  const { loadScenarios, setSelectedScenarioId } = useScenarioStore();
  const [profile, setProfile] = useState<ScenarioProfileInput>(DEFAULT_PROFILE);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function updateProfile<K extends keyof ScenarioProfileInput>(
    key: K,
    value: ScenarioProfileInput[K],
  ): void {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const saved = await createScenarioProfile(profile);
      setSelectedScenarioId(saved.id);
      await loadScenarios();
      setSuccess(`Saved ${saved.name} as ${saved.id} with ${saved.row_count} generated intervals.`);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save building profile.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section>
      <PageHeader
        title="Settings"
        description="Create building profiles, cooling assets, and comfort settings for custom optimization runs."
      />

      {error ? (
        <Alert className="mb-6 border-red-200 bg-red-50 text-red-800">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Unable to save profile</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {success ? (
        <Alert className="mb-6 border-green-200 bg-green-50 text-green-800">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <AlertTitle>Profile saved</AlertTitle>
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card className="border-slate-100 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Building Profile</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Building name
              <input
                className="mt-2 h-10 w-full rounded-md border border-slate-200 px-3"
                value={profile.name}
                onChange={(event) => updateProfile("name", event.target.value)}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Building type
              <Select
                value={profile.building_type}
                onValueChange={(value) => updateProfile("building_type", value as BuildingType)}
              >
                <SelectTrigger className="mt-2">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="residential">Household</SelectItem>
                  <SelectItem value="commercial">Clinic / Office</SelectItem>
                  <SelectItem value="school">School</SelectItem>
                </SelectContent>
              </Select>
            </label>

            <NumberField
              label="Area m2"
              value={profile.floor_area_m2}
              onChange={(value) => updateProfile("floor_area_m2", value)}
            />
            <NumberField
              label="Max AC units"
              value={profile.max_ac_units}
              onChange={(value) => updateProfile("max_ac_units", Math.round(value))}
            />
            <NumberField
              label="AC rated power kW"
              value={profile.ac_power_kw}
              step={0.05}
              onChange={(value) => updateProfile("ac_power_kw", value)}
            />
            <NumberField
              label="Comfort min C"
              value={profile.comfort_min_c}
              onChange={(value) => updateProfile("comfort_min_c", value)}
            />
            <NumberField
              label="Comfort max C"
              value={profile.comfort_max_c}
              onChange={(value) => updateProfile("comfort_max_c", value)}
            />
          </CardContent>
        </Card>

        <Card className="border-slate-100 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Solar & Battery</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={profile.has_solar}
                onChange={(event) => updateProfile("has_solar", event.target.checked)}
              />
              Solar enabled
            </label>
            <NumberField
              label="Solar capacity kW"
              value={profile.solar_capacity_kw}
              disabled={!profile.has_solar}
              onChange={(value) => updateProfile("solar_capacity_kw", value)}
            />
            <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={profile.has_battery}
                onChange={(event) => updateProfile("has_battery", event.target.checked)}
              />
              Battery enabled
            </label>
            <NumberField
              label="Battery capacity kWh"
              value={profile.battery_capacity_kwh}
              disabled={!profile.has_battery}
              onChange={(value) => updateProfile("battery_capacity_kwh", value)}
            />
            <Button
              className="w-full bg-[#0F6CBD] text-white hover:bg-[#0c5a9e]"
              disabled={isSaving}
              onClick={() => void handleSave()}
            >
              <Save className="mr-2 size-4" />
              Save Building Profile
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step = 1,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        className="mt-2 h-10 w-full rounded-md border border-slate-200 px-3 disabled:bg-slate-100"
        type="number"
        min={0}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
