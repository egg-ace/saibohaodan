// Non-destructive R2 mirror using rclone's S3-compatible remote.
import { execFileSync } from "node:child_process";
const [op, remote] = process.argv.slice(2);
if (!["download", "upload"].includes(op) || !remote?.match(/^[\w-]+:[\w-]+$/))
  throw Error("用法 node scripts/images.mjs download|upload remote:bucket");
const paths = [remote, "data/images"];
if (op === "upload") paths.reverse();
execFileSync(
  "rclone",
  [
    "copy",
    ...paths,
    "--ignore-existing",
    "--max-depth",
    "1",
    "--include",
    "*.{webp,jpg,gif,png}",
  ],
  { stdio: "inherit" },
);
