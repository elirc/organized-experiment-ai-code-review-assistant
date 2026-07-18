import { z } from "zod";

const projectContextSchema = z
  .array(
    z.object({
      path: z.string().min(1),
      content: z.string()
    })
  )
  .optional();

export const projectRuleSchema = z.object({
  language: z.string().min(1),
  framework: z.string().optional().default(""),
  preferredPatterns: z.array(z.string()).default([]),
  ignorePatterns: z.array(z.string()).default([])
});

export const projectCreateSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(60).regex(/^[a-z0-9-]+$/i),
  description: z.string().optional()
});

export const reviewFindingSchema = z.object({
  file: z.string().min(1),
  startLine: z.number().int().nonnegative(),
  endLine: z.number().int().nonnegative(),
  severity: z.enum(["critical", "warning", "suggestion", "praise"]),
  message: z.string().min(1).max(4000),
  explanation: z.string().optional()
});

export const templateSchema = z.object({
  projectId: z.string().uuid().optional().nullable(),
  name: z.string().min(2).max(120),
  reviewType: z.string().min(2).max(80),
  systemPrompt: z.string().min(10),
  version: z.number().int().positive().default(1),
  isActive: z.boolean().default(true)
});

export const shareLinkSchema = z.object({
  reviewId: z.string().uuid(),
  isPublic: z.boolean().default(true),
  password: z.string().min(6).optional(),
  expiresInDays: z.number().int().positive().optional()
});

export const reviewSourceSchema = z.discriminatedUnion("inputType", [
  z.object({
    inputType: z.literal("diff"),
    title: z.string().optional(),
    projectId: z.string().uuid(),
    diff: z.string().min(1),
    promptTemplateId: z.string().uuid().optional(),
    rules: projectRuleSchema.optional(),
    projectContext: projectContextSchema
  }),
  z.object({
    inputType: z.literal("code"),
    title: z.string().optional(),
    projectId: z.string().uuid(),
    filePath: z.string().min(1),
    code: z.string().min(1),
    promptTemplateId: z.string().uuid().optional(),
    rules: projectRuleSchema.optional(),
    projectContext: projectContextSchema
  }),
  z.object({
    inputType: z.literal("files"),
    title: z.string().optional(),
    projectId: z.string().uuid(),
    files: z
      .array(
        z.object({
          path: z.string().min(1),
          content: z.string().min(1)
        })
      )
      .min(1),
    promptTemplateId: z.string().uuid().optional(),
    rules: projectRuleSchema.optional(),
    projectContext: projectContextSchema
  }),
  z.object({
    inputType: z.literal("github_pr"),
    title: z.string().optional(),
    projectId: z.string().uuid(),
    githubPrUrl: z.string().url(),
    promptTemplateId: z.string().uuid().optional(),
    rules: projectRuleSchema.optional(),
    projectContext: projectContextSchema
  })
]);
