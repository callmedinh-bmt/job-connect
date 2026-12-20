import { route } from "@/lib/api";
import { inviteMemberSchema, removeMemberQuerySchema, updateMemberRoleSchema } from "@/modules/company/dto";
import { inviteMember, listMembers, removeMember, updateMemberRole } from "@/modules/company/service";

export const GET = route(
    { roles: ["COMPANY"] },
    async ({ actor }) => listMembers(actor),
);

export const POST = route(
    { roles: ["COMPANY"], body: inviteMemberSchema, status: 201 },
    async ({ actor, body }) => inviteMember(actor, body),
);

export const PATCH = route(
    { roles: ["COMPANY"], body: updateMemberRoleSchema },
    async ({ actor, body }) => updateMemberRole(actor, body.userId, body.role),
);

export const DELETE = route(
    { roles: ["COMPANY"], query: removeMemberQuerySchema },
    async ({ actor, query }) => removeMember(actor, query.userId),
);
