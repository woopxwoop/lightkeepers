/** What a syllable can start with, so words break as "Stone-thresher". */
const ONSET =
  /(?<=\p{L}{3})(?:str|thr|[bcdfgkpt]r|[bcfgkps]l|[cpstw]h|[b-df-hj-np-tv-xz])(?=[aeiouy]\p{L}{2})/gu;

/** Lets long words in a name break with a hyphen where space is tight. */
export function softHyphens(name: string): string {
  return name.replace(/\p{L}{11,}/gu, (word) =>
    word.replace(ONSET, "\u00AD$&"),
  );
}
