// ══════════════════════════════════════════
//  Seasonal opening (owner, 2026-12-03): every issue opens with something seasonal and tied to
//  Rudolf Steiner and anthroposophy, then goes into the big events. The texts are written here by
//  hand and checked, so the model never has to invent Steiner facts; Claude only weaves the season
//  into the note and the week's title.
// ══════════════════════════════════════════

export interface Season {
  key: string;
  name: string;      // "Advent"
  moment: string;    // "the second week of Advent, with the second Advent Sunday on December 6"
  text: string;      // two to four checked sentences
  headline?: string; // "Second week of Advent": the season box's heading when it is more exact than name
  focus?: string;    // one line for this week, from the checked text above
}

const DAY = 86400000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ORD = ["first", "second", "third", "fourth"];

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const md = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;

// Western Easter Sunday (anonymous Gregorian computus)
export function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(y, month - 1, day);
}

// First Sunday of Advent: the fourth Sunday before Christmas (November 27 to December 3)
export function adventSunday(y: number): Date {
  const xmas = utc(y, 11, 25);
  const back = xmas.getUTCDay() === 0 ? 7 : xmas.getUTCDay();
  return new Date(xmas.getTime() - (back + 21) * DAY);
}

const TEXT: Record<string, string> = {
  advent: "Advent is the season of waiting for the light. In many Waldorf schools it opens with the Advent spiral, where each child walks a path of evergreens in the dark, lights a candle at the center and sets it down on the way back out. The four weeks are often linked to the four kingdoms of nature: the light of stones, of plants, of animals and finally of human beings. Rudolf Steiner brought the Oberufer Christmas plays, old folk plays collected by his teacher Karl Julius Schröer, into the life of the anthroposophical movement, and the Shepherds' Play is still performed in schools and communities every December.",
  holynights: "The twelve Holy Nights run from Christmas to Epiphany on January 6. Rudolf Steiner spoke of them as a time when the soul is especially open, and he retold the Norwegian Dream Song of Olaf Åsteson, who sleeps through these nights and wakes with what he has seen. It was also over these nights, from December 24, 1923 to January 1, 1924, that Steiner held the Christmas Conference at the Goetheanum in Dornach, refounded the General Anthroposophical Society and gave the Foundation Stone Meditation.",
  epiphany: "Epiphany remembers the three kings and the Baptism in the Jordan, which Rudolf Steiner described as the moment the Christ entered Jesus of Nazareth. These are the darkest weeks of the northern winter, and many study groups use them for steady inner work with the Foundation Stone Meditation or the Calendar of the Soul.",
  steinerbirth: "Rudolf Steiner was born at the end of February 1861 in Kraljevec, then part of Austria-Hungary, and died at the Goetheanum in Dornach on March 30, 1925. Many branches mark both days with a reading or a talk, and these weeks are a good time to return to one of his basic books, such as Theosophy or How to Know Higher Worlds.",
  lent: "The weeks before Easter are a time of preparation. Rudolf Steiner died at the Goetheanum on March 30, 1925, and many branches remember him in these weeks. His Calendar of the Soul, with one verse for each week of the year, begins again at Easter.",
  easter: "Easter is the festival at the heart of the anthroposophical year: the Calendar of the Soul begins its 52 weekly verses with Easter week. Rudolf Steiner described the Mystery of Golgotha as the turning point of earth evolution, and the forty days to Ascension carry that festival on.",
  whitsun: "From Ascension to Whitsun the year moves toward community. Rudolf Steiner called Whitsun the festival of the free individuality: the flames come to each person separately, and yet they understand one another.",
  stjohn: "St. John's Tide, around June 24, is the high point of summer. Rudolf Steiner described the year as the breathing of the earth, breathing out toward midsummer and in again toward Christmas, and he spoke of the archangel Uriel as the spirit of this season. Many communities gather around a St. John's fire.",
  summer: "High summer is the time when the earth has breathed out most fully, in Rudolf Steiner's picture of the year. Many biodynamic farms are in the middle of harvest, and it's a good season to read the Calendar of the Soul outdoors and to visit a farm near you.",
  schoolyear: "The first Waldorf school opened in Stuttgart on September 7, 1919, for the children of the Waldorf-Astoria cigarette factory, with Rudolf Steiner training its first teachers. Every September, schools around the world begin their year in that same impulse.",
  michaelmas: "Michaelmas, on September 29, is the autumn festival of courage. Rudolf Steiner spoke of the archangel Michael as the spirit of our age since 1879, and hoped Michaelmas would become a festival of strength of will. His last address, given on September 28, 1924, was on the eve of Michaelmas.",
  martinmas: "November is the month of remembering. Around All Souls on November 2 many branches read to those who have died, a practice Rudolf Steiner encouraged, and on Martinmas, November 11, Waldorf children carry their lanterns out into the early dark, a small light against the coming winter.",
};

const NAME: Record<string, string> = {
  advent: "Advent", holynights: "The Holy Nights", epiphany: "Epiphany", steinerbirth: "Late winter",
  lent: "Lent", easter: "Easter", whitsun: "Ascension and Whitsun", stjohn: "St. John's Tide",
  summer: "High summer", schoolyear: "A new school year", michaelmas: "Michaelmas", martinmas: "Martinmas and All Souls",
};

function make(key: string, moment: string, extra: Partial<Season> = {}): Season {
  return { key, name: NAME[key], moment, text: TEXT[key], ...extra };
}

// The four Advent weeks and their kingdoms of nature, as in the Advent text above (owner, 2026-12-10)
const KINGDOM = ["stones", "plants", "animals", "human beings"];
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

// The season of the day the issue is read (the day after the Thursday draft)
export function seasonOf(day: Date): Season {
  const y = day.getUTCFullYear();
  const d = utc(y, day.getUTCMonth(), day.getUTCDate());
  const t = d.getTime();
  const adv = adventSunday(y);
  if (d.getUTCMonth() === 11 && d.getUTCDate() >= 24) return make("holynights", "the Holy Nights, from Christmas Eve to Epiphany");
  if (t >= adv.getTime()) {
    const week = Math.min(3, Math.floor((t - adv.getTime()) / (7 * DAY)));
    const next = new Date(adv.getTime() + (week + 1) * 7 * DAY);
    const moment = week < 3
      ? `the ${ORD[week]} week of Advent, with the ${ORD[week + 1]} Advent Sunday on ${md(next)}`
      : "the fourth and last week of Advent, with Christmas Eve on December 24";
    return make("advent", moment, { headline: `${cap(ORD[week])} week of Advent`,
      focus: `In the ${ORD[week]} week, the light of the ${KINGDOM[week]}.` });
  }
  if (d.getUTCMonth() === 0 && d.getUTCDate() <= 6) return make("holynights", "the last of the Holy Nights, with Epiphany on January 6");
  const e = easter(y);
  const ash = new Date(e.getTime() - 46 * DAY), asc = new Date(e.getTime() + 39 * DAY), pent = new Date(e.getTime() + 49 * DAY);
  if (t >= pent.getTime() + 7 * DAY && t < utc(y, 6, 1).getTime() && t >= utc(y, 5, 10).getTime()) return make("stjohn", "the weeks around St. John's Day, June 24");
  if (t >= asc.getTime() - 3 * DAY && t <= pent.getTime() + 3 * DAY) return make("whitsun", `the days between Ascension (${md(asc)}) and Whitsun (${md(pent)})`);
  if (t >= e.getTime() - 7 * DAY && t < asc.getTime() - 3 * DAY) return make("easter", `Eastertide, with Easter Sunday on ${md(e)}`);
  if (t >= ash.getTime() && t < e.getTime() - 7 * DAY) return make("lent", `Lent, with Easter on ${md(e)}`);
  const m = d.getUTCMonth(), dd = d.getUTCDate();
  if (m === 0 || (m === 1 && dd < 15)) return make("epiphany", "the weeks after Epiphany");
  if (m === 1 || m === 2 || m === 3) return make("steinerbirth", "the weeks around Rudolf Steiner's birthday (February 27) and the day of his death (March 30)");
  if (m === 4 || (m === 5 && dd < 10)) return make("whitsun", `the season after Whitsun (${md(pent)})`);
  if (m === 5 || (m === 6 && dd < 10)) return make("stjohn", "the weeks around St. John's Day, June 24");
  if (m === 6 || m === 7) return make("summer", "high summer");
  if (m === 8 && dd < 20) return make("schoolyear", "the start of the school year");
  if (m === 8 || m === 9) return make("michaelmas", "Michaelmas, September 29, and the weeks after it");
  return make("martinmas", "November, with All Souls on the 2nd and Martinmas on the 11th");
}
