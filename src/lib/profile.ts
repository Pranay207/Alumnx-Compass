import { z } from "zod";
import { uniqueSkills } from "./domain";
import type { Profile } from "./types";
export function cleanProfile(profile: Profile): Profile {
  return {
    ...profile,
    skills: uniqueSkills(profile.skills),
    qualifications: [...new Map(profile.qualifications.map((value) => [value.trim().toLowerCase(), value.trim()])).values()].filter(Boolean),
    targetRole: profile.targetRole.trim(),
    location: profile.location.trim(),
  };
}
export const profileSchema = z.object({
  skills: z.array(z.string().max(80)).max(70),
  experienceYears: z.number().min(0).max(70).nullable(),
  qualifications: z.array(z.string().max(200)).max(20),
  targetRole: z.string().max(120),
  location: z.string().max(120),
  workMode: z.enum(["", "Remote", "Hybrid", "Onsite"]),
}).transform(cleanProfile);
