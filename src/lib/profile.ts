import { z } from "zod";
export const profileSchema = z.object({
  skills: z.array(z.string().max(80)).max(70),
  experienceYears: z.number().min(0).max(70).nullable(),
  qualifications: z.array(z.string().max(200)).max(20),
  targetRole: z.string().max(120),
  location: z.string().max(120),
  workMode: z.enum(["", "Remote", "Hybrid", "Onsite"]),
});
