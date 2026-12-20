import fs from "node:fs";
import path from "node:path";
import { env, pipeline } from "@huggingface/transformers";
import { moduleLogger } from "../src/lib/logger";

const MODEL_ID = "Xenova/multilingual-e5-small";
const log = moduleLogger("download-model");

function getDirectorySizeBytes(dirPath: string): number {
    if (!fs.existsSync(dirPath)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            total += getDirectorySizeBytes(fullPath);
        } else if (entry.isFile()) {
            total += fs.statSync(fullPath).size;
        }
    }
    return total;
}

async function main() {
    const cacheDir = path.resolve(process.env.MODEL_CACHE_DIR ?? "./.cache/models");
    fs.mkdirSync(cacheDir, { recursive: true });

    env.cacheDir = cacheDir;
    env.useFSCache = true;
    env.allowRemoteModels = true;

    const started = Date.now();
    log.info({ model: MODEL_ID, cacheDir }, "downloading embedding model");

    const extractor = await pipeline("feature-extraction", MODEL_ID, {
        cache_dir: cacheDir,
    });

    if (typeof extractor.dispose === "function") {
        await extractor.dispose();
    }

    const sizeBytes = getDirectorySizeBytes(cacheDir);
    const sizeMb = Number((sizeBytes / (1024 * 1024)).toFixed(2));
    log.info({ model: MODEL_ID, cacheDir, sizeBytes, sizeMb, ms: Date.now() - started }, "model download completed");
}

main()
    .then(() => {
        process.exit(0);
    })
    .catch((err) => {
        log.error({ err: err instanceof Error ? err.message : String(err) }, "model download failed");
        process.exit(1);
    });
