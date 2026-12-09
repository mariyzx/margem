import { z } from "zod";

export const healthStatusSchema = z.enum(["ok", "error"]);
export type HealthStatus = z.infer<typeof healthStatusSchema>;
export * from "./account";
export * from "./auth";
export * from "./editor-layout";
export * from "./limits";
export * from "./notebooks";
export * from "./questions";
export * from "./reviews";
export * from "./sources";
export * from "./search";
export * from "./ai";
export * from "./studio";
export * from "./data-export";
