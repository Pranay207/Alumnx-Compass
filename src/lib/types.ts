export type Category =
  "Programs" | "Fees" | "Schedules" | "Careers" | "Jobs" | "Other";
export type Rating = "Happy" | "Neutral" | "Not happy";
export type JobSearch = { keyword: string; location?: string };
export type Source = { id: string; title: string; text: string; url: string };
export type Usage = {
  id: string;
  stage: string;
  model: string;
  input: number | null;
  output: number | null;
  cached: number;
  thinking: number;
  cost: number | null;
  duration: number;
  status: "success" | "error";
  rate: { input: number; output: number; cached: number; date: string } | null;
  inputSource?: "provider" | "countTokens";
};
export type Profile = {
  skills: string[];
  experienceYears: number | null;
  qualifications: string[];
  targetRole: string;
  location: string;
  workMode: string;
};
export type Job = {
  id: string;
  title: string;
  company: string;
  url: string;
  description: string;
  skills: string[];
  experienceYears: number | null;
  experienceMaxYears?: number | null;
  experienceLabel?: string;
  detailsSource?: string;
  applicationDeadline?: string;
  availabilityNote?: string;
  location: string;
  workMode: string;
  score: number | null;
  matched: string[];
  gaps: string[];
  missing: string[];
  fit?: {
    coverage: number;
    experience: "meets" | "below" | "above" | "unknown";
    reasons: string[];
    caveats: string[];
  };
};
export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  category?: Category;
  sources?: Source[];
  jobs?: Job[];
  usage?: Usage[];
  feedback?: Rating;
  sentiment?: { value: Rating | "Unknown"; reason: string };
  attachment?: { id: string; name: string };
  preview?: boolean;
  error?: boolean;
  requestId?: string;
  replyTo?: string;
  jobSearch?: JobSearch;
  retrieval?: {
    method: "hybrid" | "keyword" | "full-document";
    chunks: number;
    fallback?: string;
  };
};
export type Conversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: Message[];
  profile?: Profile;
  summary?: string;
  memoryThrough?: number;
  memorySource?: "model" | "transcript";
  profileAttachmentId?: string;
  creditDataConfirmed?: boolean;
};
export type AppStatus = {
  storage: "local" | "supabase";
  ai: boolean;
  jobs: boolean;
  pricing: boolean;
  creditGateway?: boolean;
};
export type Workspace = { conversations: Conversation[]; status: AppStatus };
export type Run = {
  id: string;
  conversationId: string;
  status: "running" | "complete" | "error";
  createdAt: string;
  expiresAt: string;
  result?: Message;
  error?: string;
  userMessageId?: string;
  question?: string;
  jobSearch?: JobSearch;
  retryOf?: string;
};
export const emptyProfile: Profile = {
  skills: [],
  experienceYears: null,
  qualifications: [],
  targetRole: "",
  location: "",
  workMode: "",
};
