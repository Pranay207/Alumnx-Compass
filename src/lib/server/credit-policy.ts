import "server-only";
import type { Conversation } from "../types";
import { creditGatewayEnabled } from "./config";
import { AppError, updateConversation, type Session } from "./store";

export async function confirmCreditProcessing(
  owner: Session,
  value: Conversation,
  confirmed = false,
  newUpload = false,
) {
  if (!creditGatewayEnabled()) return value;
  if (!confirmed && (newUpload || !value.creditDataConfirmed))
    throw new AppError(
      "The Alumnx credit service logs AI prompts and responses for organizers. Confirm that this conversation and resume contain only sample or anonymized, non-confidential data. Refresh the app if the confirmation window does not appear.",
      400,
      "credit_confirmation_required",
    );
  if (value.creditDataConfirmed) return value;
  return updateConversation(owner, value.id, (current) => { current.creditDataConfirmed = true; });
}
