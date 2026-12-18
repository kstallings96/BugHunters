import type { BugClass } from "@/machines/types";

/**
 * Human App cards (/teacher/print), the unplugged opener: one student plays
 * the app and follows the secret rule, the class calls out inputs, then finds
 * and classifies the bug. One loud, two silent, one the request didn't cover.
 */
export interface HumanAppCard {
  title: string;
  /** Read aloud to the class. */
  request: string;
  /** Only the student playing the app reads this. */
  secret: string;
  examples: { input: string; say: string }[];
  kind: BugClass;
  /** For the teacher: what's wrong and what it should say. */
  answer: string;
}

export const HUMAN_APP_CARDS: HumanAppCard[] = [
  {
    title: "Bonus Points",
    request: "Add 10 bonus points to my score.",
    secret: "Add 10. But if the score is 0, say “ERROR ERROR”.",
    examples: [
      { input: "5", say: "15" },
      { input: "40", say: "50" },
      { input: "0", say: "ERROR ERROR" },
    ],
    kind: "loud",
    answer: "0 gives an answer that's clearly broken. It should say 10.",
  },
  {
    title: "Potion Counter",
    request: "Each potion heals 10 points. How many potions do I need? Round up to whole potions.",
    secret: "Divide by 10. Always round down.",
    examples: [
      { input: "20", say: "2 potions" },
      { input: "25", say: "2 potions" },
      { input: "38", say: "3 potions" },
    ],
    kind: "silent",
    answer: "It doesn't follow “Round up to whole potions”. 25 should say 3 potions. Numbers like 20 hide the bug.",
  },
  {
    title: "Gamer Tag",
    request: "Put “Pro” in front of my name. Names can have up to 12 letters.",
    secret: "Say “Pro” and the name. But cut names at 8 letters, and don't say you did.",
    examples: [
      { input: "Max", say: "Pro Max" },
      { input: "Dragonfly", say: "Pro Dragonfl" },
      { input: "Thunderbolt", say: "Pro Thunderb" },
    ],
    kind: "silent",
    answer: "It doesn't follow “up to 12 letters”. Dragonfly has 9 letters, so it should say Pro Dragonfly. Short names hide the bug.",
  },
  {
    title: "Who Won?",
    request: "Tell me who won: player 1 or player 2. The higher score wins.",
    secret: "Say who has the higher score. If it's a tie, say “Player 1 wins”.",
    examples: [
      { input: "30 and 20", say: "Player 1 wins" },
      { input: "15 and 60", say: "Player 2 wins" },
      { input: "50 and 50", say: "Player 1 wins" },
    ],
    kind: "unspecified",
    answer: "It didn't say what to do in a tie, so the app decided. Any fair idea is fine: “It's a tie”, play again, or both win.",
  },
];
