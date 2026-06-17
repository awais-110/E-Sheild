"use client";

import { useMemo, useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import * as XLSX from "xlsx";

import { PageHeader } from "@/components/shared/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getWeatherData, uploadScenarioFile } from "@/lib/api";
import {
  formatFileSize,
  validateUploadFile,
} from "@/lib/utils";

const REQUIRED_COLUMNS = [
  "timestamp_local",
  "grid_available",
  "tariff_pkr_per_kwh",
  "temperature_c",
] as const;

const REQUIRED_SHEETS = [
  "Interval_Inputs",
  "Scenario_Profiles",
  "Energy_Assets",
  "Appliances",
  "Baseline_Schedule",
] as const;

interface ParsedFileInfo {
  name: string;
  size: number;
  rows: number;
  columns: string[];
  sheets: string[];
  requiresWorkbookSheets: boolean;
}

function normalizeColumnName(column: string): string {
  const normalized = column.trim().toLowerCase().replaceAll(" ", "_");
  const aliases: Record<string, string> = {
    outdoor_temp_c: "temperature_c",
    temperature: "temperature_c",
    temp_c: "temperature_c",
    tariff_pkr_kwh: "tariff_pkr_per_kwh",
    tariff: "tariff_pkr_per_kwh",
    occupancy: "occupancy_count",
    relative_humidity_pct: "humidity_pct",
  };

  return aliases[normalized] ?? normalized;
}

export default function UploadPage() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileInfo, setFileInfo] = useState<ParsedFileInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);

  const validationRows = useMemo(() => {
    const columns = new Set(fileInfo?.columns ?? []);

    return REQUIRED_COLUMNS.map((column) => ({
      column,
      isValid: columns.has(column),
      issue: columns.has(column) ? "Column detected" : "Required column missing",
    }));
  }, [fileInfo]);

  const sheetValidationRows = useMemo(() => {
    const sheets = new Set(fileInfo?.sheets ?? []);

    if (!fileInfo?.requiresWorkbookSheets) {
      return [];
    }

    return REQUIRED_SHEETS.map((sheet) => ({
      column: sheet,
      isValid: sheets.has(sheet),
      issue: sheets.has(sheet) ? "Sheet detected" : "Required sheet missing",
    }));
  }, [fileInfo]);

  async function parseFile(nextFile: File): Promise<void> {
    const validationError = validateUploadFile(nextFile);
    setError(null);
    setSuccess(null);

    if (validationError) {
      setFile(null);
      setFileInfo(null);
      setError(validationError);
      return;
    }

    const buffer = await nextFile.arrayBuffer();
    const extension = nextFile.name.toLowerCase().split(".").pop() ?? "";
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames.includes("Interval_Inputs")
      ? "Interval_Inputs"
      : workbook.SheetNames[0];

    if (!firstSheetName) {
      setError("The uploaded file does not contain a worksheet.");
      return;
    }

    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: "",
    });
    const columns =
      rows.length > 0 ? Object.keys(rows[0]).map(normalizeColumnName) : [];

    setFile(nextFile);
    setFileInfo({
      name: nextFile.name,
      size: nextFile.size,
      rows: rows.length,
      columns,
      sheets: workbook.SheetNames,
      requiresWorkbookSheets: extension === "xlsx" || extension === "xls",
    });
  }

  async function handleFileSelection(nextFile: File | undefined): Promise<void> {
    if (!nextFile) {
      return;
    }

    try {
      await parseFile(nextFile);
    } catch {
      setError("Unable to parse the uploaded file. Check the file format.");
      setFile(null);
      setFileInfo(null);
    }
  }

  async function handleProcessFile(): Promise<void> {
    if (!file) {
      setError("Choose a file before processing.");
      return;
    }

    setIsProcessing(true);
    setProgress(35);
    setError(null);
    setSuccess(null);

    try {
      const response = await uploadScenarioFile(file);
      setProgress(100);
      if (!response.success) {
        const validationMessage =
          response.validation_errors.length > 0
            ? response.validation_errors
                .map((item) => `${item.column}: ${item.message}`)
                .join(" ")
            : "The uploaded file did not pass backend validation.";

        setError(validationMessage);
        setProgress(0);
        return;
      }

      setSuccess(`${response.rows_loaded.toLocaleString()} rows loaded successfully.`);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Upload failed. Try again.",
      );
      setProgress(0);
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleFetchWeather(): Promise<void> {
    setError(null);
    setSuccess(null);
    setIsProcessing(true);
    setProgress(40);

    try {
      const weather = await getWeatherData();
      setProgress(100);
      setSuccess(
        `${weather.hourly.time.length.toLocaleString()} live weather rows fetched from ${weather.source}.`,
      );
    } catch (weatherError) {
      setError(
        weatherError instanceof Error
          ? weatherError.message
          : "Unable to fetch live weather.",
      );
      setProgress(0);
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <section>
      <PageHeader
        title="Upload Data"
        description="Import interval energy data from Excel or CSV, validate required columns, and send the file to the optimization API."
      />

      {error ? (
        <Alert className="mb-6 border-red-200 bg-red-50 text-red-800">
          <XCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Upload issue</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {success ? (
        <Alert className="mb-6 border-green-200 bg-green-50 text-green-800">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <AlertTitle>Upload complete</AlertTitle>
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="border-slate-100 shadow-sm">
        <CardContent
          className="mt-6 flex min-h-[260px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 text-center transition-colors hover:border-[#0F6CBD] hover:bg-blue-50"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void handleFileSelection(event.dataTransfer.files[0]);
          }}
        >
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept=".xlsx,.xls,.csv"
            onChange={(event) => {
              void handleFileSelection(event.target.files?.[0]);
            }}
          />
          <Upload className="size-12 text-[#0F6CBD]" aria-hidden="true" />
          <h3 className="mt-4 text-lg font-semibold text-slate-950">
            Drop Excel file here
          </h3>
          <p className="mt-2 text-sm text-slate-600">
            Accepted formats: .xlsx, .xls, .csv. Maximum file size: 50MB.
          </p>
        </CardContent>
      </Card>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={isProcessing}
          onClick={() => void handleFetchWeather()}
        >
          Fetch Live Weather
        </Button>
      </div>

      {fileInfo ? (
        <div className="mt-6 grid gap-6 xl:grid-cols-[320px_1fr]">
          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSpreadsheet className="size-5 text-green-600" />
                File Info
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <p className="text-slate-500">Name</p>
                <p className="break-all font-medium text-slate-950">
                  {fileInfo.name}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Size</p>
                <p className="font-medium text-slate-950">
                  {formatFileSize(fileInfo.size)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Rows detected</p>
                <p className="font-medium text-slate-950">
                  {fileInfo.rows.toLocaleString()}
                </p>
              </div>
              {isProcessing ? <Progress value={progress} /> : null}
              <Button
                className="w-full bg-[#0F6CBD] text-white hover:bg-[#0c5a9e]"
                disabled={
                  isProcessing ||
                  validationRows.some((row) => !row.isValid) ||
                  (fileInfo.requiresWorkbookSheets &&
                    sheetValidationRows.some((row) => !row.isValid))
                }
                onClick={() => void handleProcessFile()}
              >
                Process File
              </Button>
            </CardContent>
          </Card>

          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Validation Results</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Column name</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Issue description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sheetValidationRows.map((row) => (
                    <TableRow key={row.column}>
                      <TableCell className="font-mono text-xs">
                        {row.column}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            row.isValid
                              ? "border-green-200 bg-green-50 text-green-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }
                        >
                          {row.isValid ? "Valid" : "Missing"}
                        </Badge>
                      </TableCell>
                      <TableCell>{row.issue}</TableCell>
                    </TableRow>
                  ))}
                  {validationRows.map((row) => (
                    <TableRow key={row.column}>
                      <TableCell className="font-mono text-xs">
                        {row.column}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            row.isValid
                              ? "border-green-200 bg-green-50 text-green-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }
                        >
                          {row.isValid ? "Valid" : "Missing"}
                        </Badge>
                      </TableCell>
                      <TableCell>{row.issue}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </section>
  );
}
