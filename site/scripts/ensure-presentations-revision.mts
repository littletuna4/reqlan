// rq:["../../reqlan rq/site/site.rq".sync_presentations]
import { fileURLToPath } from "node:url";

import { ensurePresentationsRevision } from "../src/lib/presentations-watch.ts";

const siteDir = fileURLToPath(new URL("..", import.meta.url));
ensurePresentationsRevision(siteDir);
