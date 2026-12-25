// CON-487: the list of changes the program carries, newest first: [{date, title, version?, fix}].
// Usage: deploy/version.sh <repo> HEAD --list | node deploy/changelog.mjs docs/OLD-CHANGES.md > changelog.json
// stdin: the versions of this repository, oldest first; the file: the changes before it, newest first.
import { readFileSync } from "node:fs";

const isFix = (title) => /\b(fix|fixes|fixed|fixing|bug|bugs|broken|no longer|crash|crashes|revert|reverts|hotfix|regression)\b/i.test(title);

// A reader never sees the name of the owner's account or of the AI helper.
const publicTitle = (title) => title
  .replace(/\bCLAUDE\.md\b/gi, "project rules")
  .replace(/\bClaude Code\b/gi, "the AI tool")
  .replace(/\bClaude\b/gi, "AI")
  .replace(/\b(bezzad|behzad|khosravifar)\b/gi, "the owner");

const entry = (date, version, title) =>
  ({ date, title: publicTitle(title), ...(version && version !== "-" ? { version } : {}), fix: isFix(title) });

const released = readFileSync(0, "utf8").split("\n").filter(Boolean).map((line) => {
  const [version, date, ...subject] = line.split("\t");
  return entry(date, version, subject.join("\t").replace(/\s*\(#\d+\)$/, ""));  // GitHub adds the pull request's number
}).reverse();

const old = readFileSync(process.argv[2], "utf8").split("\n").flatMap((line) => {
  const m = /^- (\d{4}-\d{2}-\d{2}) · (\S+) · (.+?)(?: \(Dalan PR \d+\))?\s*$/.exec(line);
  return m ? [entry(m[1], m[2], m[3])] : [];
});

console.log(JSON.stringify([...released, ...old]));
