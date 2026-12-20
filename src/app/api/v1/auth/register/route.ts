import { route } from "@/lib/api";
import { registerSchema } from "@/modules/identity/dto";
import { registerUser } from "@/modules/identity/service";

export const POST = route(
    {
        public: true,
        body: registerSchema,
        limit: { bucket: "register", max: 5, windowSeconds: 60 },
        status: 201,
    },
    async ({ body }) => registerUser(body),
);
