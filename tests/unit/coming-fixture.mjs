// town.json no longer has a "coming" building (build 8 is posted). Tests that cover the coming
// behaviour build it here: a deep copy of the real town.json with build-8 put back to the shape
// it had while unposted (status "coming", no papers, everyone missing). data/town.json is never edited.
import { readFileSync } from "node:fs";

export const realTown = () => JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));

export function comingTown(town = realTown()) {
  const t = JSON.parse(JSON.stringify(town));
  const b = t.places.find((p) => p.id === "build-8");
  b.status = "coming";
  b.papers = [];
  b.missing = [...b.members];
  return t;
}
