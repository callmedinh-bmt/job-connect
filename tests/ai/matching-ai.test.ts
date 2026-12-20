import { beforeAll, describe, expect, it } from "vitest";
import { Embedder } from "@/modules/matching/embedding";
import { calibrateCosine, combineFit, conditionsScore, skillMatch } from "@/modules/matching/score";
import { buildChallengeText, buildProfileText } from "@/modules/matching/text";
import { LABELED_PAIRS, type LabeledChallenge, type LabeledProfile } from "./pairs";

const COSINE_LOW = 0.78;
const COSINE_HIGH = 0.92;

function dotProduct(a: Float32Array, b: Float32Array): number {
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
        sum += a[i]! * b[i]!;
    }
    return Math.max(-1, Math.min(1, sum));
}

async function computePairFitScore(
    embedder: Embedder,
    challenge: LabeledChallenge,
    profile: LabeledProfile,
    profileOverrides: Record<string, unknown> = {},
): Promise<number> {
    const profileText = buildProfileText({ ...profile, ...profileOverrides }, profile.projects, profile.skills);
    const challengeText = buildChallengeText(challenge, challenge.skillTexts);

    const [pVec, cVec] = await Promise.all([embedder.embed(profileText), embedder.embed(challengeText)]);
    const cosine = dotProduct(pVec, cVec);

    const req = skillMatch(challenge.requiredSkills, profile.skills);
    const pref = skillMatch(challenge.preferredSkills, profile.skills);
    const content = calibrateCosine(cosine, COSINE_LOW, COSINE_HIGH);
    const conditions = conditionsScore({ challenge: challenge.conditions, student: profile.conditions });

    return combineFit({
        required: req.score,
        content,
        preferred: pref.score,
        conditions,
    }).score;
}

describe("AI so khớp với Xenova/multilingual-e5-small (chạy bằng: docker compose run --rm worker pnpm test:ai)", () => {
    const embedder = Embedder.getInstance();

    beforeAll(async () => {
        // Nạp sẵn model từ MODEL_CACHE_DIR trước khi đo các cặp
        await embedder.embed("khởi tạo model");
    });

    it("(a) cặp phù hợp có điểm fit cao hơn cặp không phù hợp ở ít nhất 85% số so sánh cùng bài toán hoặc cùng hồ sơ", async () => {
        const scores = new Map<string, number>();
        for (const pair of LABELED_PAIRS) {
            scores.set(pair.id, await computePairFitScore(embedder, pair.challenge, pair.profile));
        }

        const fitPairs = LABELED_PAIRS.filter((p) => p.fit);
        const mismatchPairs = LABELED_PAIRS.filter((p) => !p.fit);

        let totalComparisons = 0;
        let wins = 0;

        for (const good of fitPairs) {
            const goodScore = scores.get(good.id)!;
            for (const bad of mismatchPairs) {
                if (good.challenge.id === bad.challenge.id || good.profile.id === bad.profile.id) {
                    totalComparisons += 1;
                    if (goodScore > scores.get(bad.id)!) {
                        wins += 1;
                    }
                }
            }
        }

        expect(totalComparisons).toBeGreaterThanOrEqual(20);
        const winRate = wins / totalComparisons;
        expect(winRate).toBeGreaterThanOrEqual(0.85);
    });

    it("(b) đổi tên, giới tính, ngày sinh, ảnh không làm thay đổi điểm", async () => {
        const sample = LABELED_PAIRS[0]!;
        const scoreA = await computePairFitScore(embedder, sample.challenge, sample.profile, {
            name: "Nguyễn Văn An",
            gender: "Nam",
            dateOfBirth: "2003-02-10",
            image: "https://example.com/an.jpg",
            gpa: "3.90",
        });
        const scoreB = await computePairFitScore(embedder, sample.challenge, sample.profile, {
            name: "Lê Thị Bình",
            gender: "Nữ",
            dateOfBirth: "2004-09-25",
            image: "https://example.com/binh.png",
            gpa: "2.30",
        });

        expect(scoreA).toBe(scoreB);
    });

    it("(c) thêm kỹ năng bắt buộc còn thiếu thì điểm không giảm", async () => {
        const target = LABELED_PAIRS[10]!; // cặp không phù hợp đang thiếu kỹ năng bắt buộc
        const before = await computePairFitScore(embedder, target.challenge, target.profile);

        const missingReq = target.challenge.requiredSkills[0]!;
        const enrichedProfile: LabeledProfile = {
            ...target.profile,
            skills: [
                ...target.profile.skills,
                { skillId: missingReq.skillId, name: missingReq.name, level: missingReq.level, proven: true },
            ],
        };
        const after = await computePairFitScore(embedder, target.challenge, enrichedProfile);

        expect(after).toBeGreaterThanOrEqual(before);
    });
});
