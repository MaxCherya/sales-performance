import { z } from "zod";
import { ALL_RANGES } from "./types.js";

export const timeRangeSchema = z.enum(ALL_RANGES as [string, ...string[]]);

export const statsQuerySchema = z
  .object({
    range: timeRangeSchema.optional().default("today"),
    // For range=custom, the dashboard passes explicit ISO timestamps. Validated
    // here so the route handler can trust them.
    start: z.string().datetime().optional(),
    end: z.string().datetime().optional(),
  })
  .refine(
    (v) => v.range !== "custom" || (!!v.start && !!v.end),
    { message: "start and end are required when range=custom" },
  )
  .refine(
    (v) => {
      if (!v.start || !v.end) return true;
      const s = new Date(v.start).getTime();
      const e = new Date(v.end).getTime();
      return s < e;
    },
    { message: "start must be earlier than end" },
  );

const groupColorSchema = z.enum(["emerald", "violet", "amber", "sky", "rose", "teal"]);

export const groupDocSchema = z.object({
  version: z.literal(1).optional(),
  updatedAt: z.string().optional(),
  groups: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().min(1).max(80),
        color: groupColorSchema,
        memberExtIds: z.array(z.string().min(1).max(64)).max(500),
      }),
    )
    .max(50),
});

export type GroupDocInput = z.infer<typeof groupDocSchema>;

export const integrationConnectSchema = z.object({
  clientId: z.string().min(1).max(200),
  clientSecret: z.string().min(1).max(500),
  jwt: z.string().min(20).max(4000),
  server: z.string().url().max(200).default("https://platform.ringcentral.com"),
});

export const integrationParamSchema = z.object({
  provider: z.enum(["ringcentral"]),
});

