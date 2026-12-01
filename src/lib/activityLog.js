/**
 * Activity logging for freelancer and project actions.
 *
 * Every call writes one ActivityLog record capturing who did what, on which
 * record, and (for edits) the field level before/after values. Logging is
 * best-effort: a failed log never blocks the action the user performed.
 */
import { base44 } from "@/api/base44Client";

let cachedActor = null;

async function currentActor() {
  if (cachedActor) return cachedActor;
  try {
    const me = await base44.auth.me();
    cachedActor = {
      id: me?.id || null,
      email: me?.email || null,
      name: me?.full_name || me?.email || null,
    };
  } catch {
    cachedActor = { id: null, email: null, name: null };
  }
  return cachedActor;
}

const MASKED_FIELDS = ["aadhaar_number", "pan_number", "bank_account_number"];

/**
 * Compare a subset of fields and return readable before/after entries.
 * Sensitive document numbers are masked.
 */
export function diffFields(before, after, fields) {
  if (!before || !after) return [];
  const changes = [];
  fields.forEach((field) => {
    const prev = before[field];
    const next = after[field];
    if (next === undefined) return;
    const prevStr = prev === null || prev === undefined ? "" : String(prev);
    const nextStr = next === null || next === undefined ? "" : String(next);
    if (prevStr === nextStr) return;
    const masked = MASKED_FIELDS.includes(field);
    changes.push({
      field,
      from: masked ? (prevStr ? "•••" : "") : prevStr || "—",
      to: masked ? (nextStr ? "•••" : "") : nextStr || "—",
    });
  });
  return changes;
}

export function describeChanges(changes) {
  return changes.map((c) => `${c.field}: ${c.from} → ${c.to}`).join("; ");
}

export async function logActivity({ module, action, entity_type, entity_id, entity_name, details, changes, source }) {
  try {
    const actor = await currentActor();
    await base44.entities.ActivityLog.create({
      module,
      action,
      entity_type: entity_type || "",
      entity_id: entity_id || "",
      entity_name: entity_name || "",
      actor_id: actor.id || "",
      actor_email: actor.email || "",
      actor_name: actor.name || "",
      details,
      changes: (changes || []).slice(0, 30),
      source: source || "",
    });
  } catch (error) {
    console.warn("Activity log failed:", error?.message);
  }
}