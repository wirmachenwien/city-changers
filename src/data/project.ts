// Project metadata. Canonical data lives in project.json (editable via
// PagesCMS); this module validates it and exposes typed access.
import { z } from 'zod';
import raw from './project.json';
import { publicationFields } from './publication-dates';

const projectSchema = z.object({
  creator: z.string().optional().default(''),
  contributor: z.string().optional().default(''),
  designer: z.string().optional().default(''),
  legalUrl: z.httpUrl(),
  repositoryUrl: z.httpUrl(),
  publisher: z.string().optional().default(''),
  rights: z.string().optional().default(''),
  ...publicationFields,
  identifier: z.string().optional().default(''),
});

export type Project = z.infer<typeof projectSchema>;

export const project: Project = projectSchema.parse(raw);
