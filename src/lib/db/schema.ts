import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
  index
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const severityEnum = pgEnum("finding_severity", [
  "critical",
  "warning",
  "suggestion",
  "praise"
]);

export const reviewStatusEnum = pgEnum("review_status", [
  "pending",
  "running",
  "complete",
  "error",
  "cancelled"
]);

export const inputTypeEnum = pgEnum("review_input_type", [
  "diff",
  "code",
  "files",
  "github_pr"
]);

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});

export const projectRules = pgTable("project_rules", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  language: text("language").notNull(),
  framework: text("framework"),
  preferredPatterns: jsonb("preferred_patterns").$type<string[]>().default([]),
  ignorePatterns: jsonb("ignore_patterns").$type<string[]>().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const promptTemplates = pgTable("prompt_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id, {
    onDelete: "cascade"
  }),
  name: text("name").notNull(),
  reviewType: text("review_type").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  version: integer("version").notNull().default(1),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title"),
    sourceType: inputTypeEnum("source_type").notNull(),
    sourceMetadata: jsonb("source_metadata").$type<Record<string, unknown>>().notNull().default({}),
    status: reviewStatusEnum("status").notNull().default("pending"),
    unifiedDiff: text("unified_diff").notNull(),
    summary: text("summary"),
    inputTokens: integer("input_tokens").default(0),
    outputTokens: integer("output_tokens").default(0),
    estimatedCostUsd: real("estimated_cost_usd").default(0),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    completedAt: timestamp("completed_at")
  },
  (table) => [index("review_project_idx").on(table.projectId)]
);

export const reviewFindings = pgTable("review_findings", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id")
    .notNull()
    .references(() => reviews.id, { onDelete: "cascade" }),
  filePath: text("file_path").notNull(),
  startLine: integer("start_line").notNull(),
  endLine: integer("end_line").notNull(),
  severity: severityEnum("severity").notNull(),
  message: text("message").notNull(),
  explanation: text("explanation"),
  diffLinePosition: integer("diff_line_position"),
  chunkIndex: integer("chunk_index").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const shareLinks = pgTable("share_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id")
    .notNull()
    .references(() => reviews.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  isPublic: boolean("is_public").notNull().default(true),
  passwordHash: text("password_hash"),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const projectRelations = relations(projects, ({ many }) => ({
  reviews: many(reviews),
  rules: many(projectRules),
  templates: many(promptTemplates)
}));

export const projectRuleRelations = relations(projectRules, ({ one }) => ({
  project: one(projects, {
    fields: [projectRules.projectId],
    references: [projects.id]
  })
}));

export const templateRelations = relations(promptTemplates, ({ one }) => ({
  project: one(projects, {
    fields: [promptTemplates.projectId],
    references: [projects.id]
  })
}));

export const reviewRelations = relations(reviews, ({ one, many }) => ({
  project: one(projects, {
    fields: [reviews.projectId],
    references: [projects.id]
  }),
  findings: many(reviewFindings),
  shareLinks: many(shareLinks)
}));

export const findingRelations = relations(reviewFindings, ({ one }) => ({
  review: one(reviews, {
    fields: [reviewFindings.reviewId],
    references: [reviews.id]
  })
}));

export const shareRelations = relations(shareLinks, ({ one }) => ({
  review: one(reviews, {
    fields: [shareLinks.reviewId],
    references: [reviews.id]
  })
}));

export type ReviewStatus = (typeof reviewStatusEnum.enumValues)[number];
export type ReviewSeverity = (typeof severityEnum.enumValues)[number];
