import type { z } from 'zod';
import type { PeriodRange } from '../periodRange.js';
import type { OptionalQuery } from '../queryHelpers.js';

export type ToolContext = {
  optional: OptionalQuery;
  userId: string;
  timeZone: string;
  range: PeriodRange;
  /** Earliest local date with any data, or null. */
  firstEntryKey: string | null;
};

export type ToolResult<TData> = {
  data: TData;
  /** Daily values (local YYYY-MM-DD → value) for the series. */
  daily: Map<string, number>;
  /** `sum` for counts and distances, `average` for measurements such as steps. */
  aggregate: 'sum' | 'average';
  /** false when a required table or column is missing; the values are then not meaningful. */
  available: boolean;
};

export type ToolHandler<TSchema extends z.ZodTypeAny = z.ZodTypeAny> = {
  schema: TSchema;
  load(context: ToolContext): Promise<ToolResult<z.input<TSchema>>>;
};

export function addDaily(daily: Map<string, number>, day: string, value: number): void {
  daily.set(day, (daily.get(day) ?? 0) + value);
}
