CREATE TABLE "TemplateVersion" (
  "templateId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "items" JSONB NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TemplateVersion_pkey" PRIMARY KEY ("templateId", "version"),
  CONSTRAINT "TemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "Template"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Preserve the current published revision of templates created before this migration.
INSERT INTO "TemplateVersion" ("templateId", "version", "name", "items", "publishedAt")
SELECT "id", "version", "name", "items", "createdAt" FROM "Template";
