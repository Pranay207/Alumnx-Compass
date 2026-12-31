export function smallTalkReply(query: string): string | null {
  const text = query.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (/^(?:hi+|he+y+|hel+o+|namaste|good morning|good afternoon|good evening)(?: (?:there|compass|alumnx compass|team))?$/.test(text)) {
    return "Hi! I’m Alumnx Compass. I can help you explore Alumnx programs, review your resume, or find jobs. What would you like help with?";
  }
  if (/^(?:thanks|thank you|thankyou)(?: very much| a lot)?$/.test(text)) {
    return "You’re welcome! Is there anything else you’d like help with?";
  }
  if (/^(?:bye|goodbye|see you)$/.test(text)) {
    return "Take care! You can return to this conversation whenever you need help.";
  }
  return null;
}
