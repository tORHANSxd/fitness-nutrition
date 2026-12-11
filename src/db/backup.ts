import { DB_SCHEMA_VERSION } from "@/db/schema";
import { backupEnvelopeSchema, type BackupEnvelope } from "@/db/validators";

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortKeysDeep(record[key]);
    }
    return sorted;
  }
  return value;
}

export async function sha256Hex(payload: unknown): Promise<string> {
  const canonical = JSON.stringify(sortKeysDeep(payload));
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(canonical);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(canonical).digest("hex");
}

export async function createSignedBackup(tables: BackupEnvelope["tables"]): Promise<BackupEnvelope> {
  const sha256 = await sha256Hex(tables);
  const envelope: BackupEnvelope = {
    schemaVersion: DB_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sha256,
    tables,
  };
  return backupEnvelopeSchema.parse(envelope);
}

export async function parseAndVerifyBackup(rawJson: string): Promise<BackupEnvelope> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("备份文件不是有效的 JSON 格式。");
  }

  const envelope = backupEnvelopeSchema.parse(parsed);
  const expectedSha = await sha256Hex(envelope.tables);
  if (expectedSha !== envelope.sha256) {
    throw new Error("备份文件 SHA-256 校验失败：数据可能已被篡改或损坏。");
  }
  return envelope;
}
