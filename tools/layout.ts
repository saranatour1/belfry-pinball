import { writeFileSync } from "node:fs";
import { tableSvg } from "./svg.ts";
writeFileSync(process.argv[2], tableSvg("", 1));
