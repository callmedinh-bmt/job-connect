import { sql } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";
import { newId } from "@/lib/ids";

export const pk = () => uuid("id").primaryKey().$defaultFn(newId);
export const ts = {
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
};
export const tstz = (name: string) => timestamp(name, { withTimezone: true });
export { sql };
