// Invisible / look-alike characters the judge refuses (mirrors backend/app/services/integrity_service.py).
const SPACE_LIKE = /[   -   　]/g;
const INVISIBLE = /[­͏؜ᅟᅠ᠎​-‏‪-‮⁠-⁤⁦-⁩ㅤ️﻿ﾠ]/g;

export interface HiddenCharacter {
  line: number;
  column: number;
  code: string;
  /** Human-readable character name, provided by the server on rejected submissions. */
  name?: string;
}

/** Replace space look-alikes with a normal space and delete zero-width/direction characters. */
export function removeHiddenCharacters(code: string): string {
  return code.replace(SPACE_LIKE, " ").replace(INVISIBLE, "");
}

export function hasHiddenCharacters(code: string): boolean {
  SPACE_LIKE.lastIndex = 0;
  INVISIBLE.lastIndex = 0;
  return SPACE_LIKE.test(code) || INVISIBLE.test(code);
}

const ANY_HIDDEN = new RegExp(`${SPACE_LIKE.source}|${INVISIBLE.source}`, "g");

/** 1-based line/column of every hidden character, for editor highlighting. */
export function findHiddenCharacters(code: string): { line: number; column: number; code: string }[] {
  const found: { line: number; column: number; code: string }[] = [];
  code.split("\n").forEach((text, i) => {
    ANY_HIDDEN.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ANY_HIDDEN.exec(text)) && found.length < 500) {
      found.push({ line: i + 1, column: m.index + 1, code: `U+${m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}` });
    }
  });
  return found;
}
