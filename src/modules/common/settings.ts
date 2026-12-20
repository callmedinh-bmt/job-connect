import { eq } from "drizzle-orm";
import { db, schema, type DbOrTx } from "@/lib/db";
import { cached, cacheDelPrefix } from "@/lib/redis";

/** Cài đặt hệ thống và giá trị mặc định. Giá trị thật nằm ở bảng system_settings. */
export const SETTING_DEFAULTS = {
    "challenge.maxEstimatedHours": 40,
    "results.deadlineDays": 14,
    "appeal.windowDays": 5,
    "retention.days": Number(process.env.RETENTION_DAYS ?? 7),
    "profile.minCompleteness": 80,
    "match.enabled": true,
    "match.cosineLow": 0.78,
    "match.cosineHigh": 0.92,
    "match.weights": { required: 45, content: 25, preferred: 15, conditions: 15 },
    "match.algorithmVersion": 1,
    "terms.version": "2026-01",
} as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;
type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K] extends number ? number : (typeof SETTING_DEFAULTS)[K] extends boolean ? boolean : (typeof SETTING_DEFAULTS)[K] extends string ? string : (typeof SETTING_DEFAULTS)[K];

async function loadAll(): Promise<Record<string, unknown>> {
    return cached("settings:all", 30, async () => {
        const rows = await db.select().from(schema.systemSettings);
        return Object.fromEntries(rows.map((r) => [r.key, r.value]));
    });
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const all = await loadAll();
    return (key in all ? all[key] : SETTING_DEFAULTS[key]) as SettingValue<K>;
}

export async function setSetting(tx: DbOrTx, key: SettingKey, value: unknown, updatedBy: string | null): Promise<void> {
    await tx.insert(schema.systemSettings).values({ key, value: value as never, updatedBy })
        .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value: value as never, updatedBy, updatedAt: new Date() } });
    await cacheDelPrefix("settings:");
}

export { eq };
