/**
 * Deterministic Georgian reading normalizer for TTS (`tts_text`).
 * Converts integers, decimals, years, currencies, percentages, and common
 * abbreviations into natural spoken Georgian words while leaving display subtitles untouched.
 */

const ONES = [
  '',
  'ერთი',
  'ორი',
  'სამი',
  'ოთხი',
  'ხუთი',
  'ექვსი',
  'შვიდი',
  'რვა',
  'ცხრა',
  'ათი',
  'თერთმეტი',
  'თორმეტი',
  'ცამეტი',
  'თოთხმეტი',
  'თხუთმეტი',
  'თექვსმეტი',
  'ჩვიდმეტი',
  'თვრამეტი',
  'ცხრამეტი',
];

const TWENTIES_BASE = ['', 'ოც', 'ორმოც', 'სამოც', 'ოთხმოც'];

const HUNDREDS = [
  '',
  'ას',
  'ორას',
  'სამას',
  'ოთხას',
  'ხუთას',
  'ექვსას',
  'შვიდას',
  'რვაას',
  'ცხრაას',
];

function convertUnder100(n: number): string {
  if (n <= 0) return '';
  if (n < 20) return ONES[n];
  const baseIdx = Math.floor(n / 20);
  const rem = n % 20;
  const base = TWENTIES_BASE[baseIdx];
  if (rem === 0) return `${base}ი`;
  return `${base}და${ONES[rem]}`;
}

function convertUnder1000(n: number): string {
  if (n <= 0) return '';
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h === 0) return convertUnder100(rem);
  if (rem === 0) return `${HUNDREDS[h]}ი`;
  return `${HUNDREDS[h]} ${convertUnder100(rem)}`;
}

/**
 * Converts a non-negative integer (0..999,999,999) into natural Georgian words.
 */
export function numberToGeorgianWords(raw: number): string {
  const n = Math.floor(Math.abs(raw));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'ნული';
  if (n > 999_999_999) return String(n);

  const parts: string[] = [];

  const millions = Math.floor(n / 1_000_000);
  const remAfterM = n % 1_000_000;
  if (millions > 0) {
    if (millions === 1) {
      parts.push(remAfterM === 0 ? 'ერთი მილიონი' : 'ერთი მილიონ');
    } else {
      parts.push(
        remAfterM === 0
          ? `${convertUnder1000(millions)} მილიონი`
          : `${convertUnder1000(millions)} მილიონ`,
      );
    }
  }

  const thousands = Math.floor(remAfterM / 1000);
  const rest = remAfterM % 1000;
  if (thousands > 0) {
    if (thousands === 1) {
      parts.push(rest === 0 ? 'ათასი' : 'ათას');
    } else {
      parts.push(
        rest === 0
          ? `${convertUnder1000(thousands)} ათასი`
          : `${convertUnder1000(thousands)} ათას`,
      );
    }
  }

  if (rest > 0) {
    parts.push(convertUnder1000(rest));
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeNumberString(raw: string): string {
  const cleaned = raw.replace(/[\s,_]/g, '');
  if (/^\d+\.\d+$/.test(cleaned)) {
    const [intPart, fracPart] = cleaned.split('.');
    const intNum = Number(intPart);
    const fracDigits = fracPart
      .split('')
      .map((d) => numberToGeorgianWords(Number(d)))
      .join(' ');
    return `${numberToGeorgianWords(intNum)} მთელი ${fracDigits}`;
  }
  const intNum = Number(cleaned);
  if (!Number.isFinite(intNum)) return raw;
  return numberToGeorgianWords(intNum);
}

const ABBREVIATION_RULES: Array<[RegExp, string]> = [
  [/და\s+ა\.?\s*შ\.?/gu, 'და ასე შემდეგ'],
  [/ე\.?\s*ი\.?/gu, 'ესე იგი'],
  [/თ\.?\s*შ\.?/gu, 'თუ შორის'],
  [/(?<!\p{L})მაგ\./gu, 'მაგალითად'],
  [/(?<!\p{L})გვ\./gu, 'გვერდი'],
  [/(?<!\p{L})სმ\./gu, 'სანტიმეტრი'],
  [/(?<!\p{L})მმ\./gu, 'მილიმეტრი'],
  [/(?<!\p{L})კმ\./gu, 'კილომეტრი'],
  [/(?<!\p{L})კგ\./gu, 'კილოგრამი'],
  [/(?<!\p{L})გრ\./gu, 'გრამი'],
  [/(?<!\p{L})წთ\./gu, 'წუთი'],
  [/(?<!\p{L})წმ\./gu, 'წამი'],
  [/(?<!\p{L})სთ\./gu, 'საათი'],
  [/(?<!\p{L})მლნ\.?(?!\p{L})/gu, 'მილიონი'],
  [/(?<!\p{L})მლრდ\.?(?!\p{L})/gu, 'მილიარდი'],
  [/(?<!\p{L})ათ\.?(?!\p{L})/gu, 'ათასი'],
  [/(?<!\p{L})შპს(?!\p{L})/gu, 'შეზღუდული პასუხისმგებლობის საზოგადოება'],
  [/(?<!\p{L})სს(?!\p{L})/gu, 'სააქციო საზოგადოება'],
  [/(?<!\p{L})აშშ(?!\p{L})/gu, 'ამერიკის შეერთებული შტატები'],
  [/(?<!\p{L})AI(?!\p{L})/g, 'ეი აი'],
  [/(?<!\p{L})API(?!\p{L})/g, 'ეი პი აი'],
  [/(?<!\p{L})YouTube(?!\p{L})/gi, 'იუთუბი'],
  [/(?<!\p{L})TikTok(?!\p{L})/gi, 'ტიკტოკი'],
  [/(?<!\p{L})Instagram(?!\p{L})/gi, 'ინსტაგრამი'],
  [/(?<!\p{L})Facebook(?!\p{L})/gi, 'ფეისბუქი'],
];

export interface GeorgianNormalizationResult {
  text: string;
  changesCount: number;
  changedItems: string[];
}

/**
 * Normalizes numbers, years, currencies, percentages, and common abbreviations
 * into spoken Georgian for TTS synthesis.
 */
export function normalizeGeorgianForTts(input: string): GeorgianNormalizationResult {
  let text = String(input ?? '');
  if (!text.trim()) return { text, changesCount: 0, changedItems: [] };

  let changesCount = 0;
  const changedItems: string[] = [];

  const track = (before: string, after: string) => {
    if (before !== after) {
      changesCount++;
      if (changedItems.length < 12) {
        changedItems.push(`${before} → ${after}`);
      }
    }
    return after;
  };

  // 1) Years with წ. / წელს / წლის
  text = text.replace(
    /(\d{4})\s*(წ\.|წლის|წელს|წელი)(?!\p{L})/gu,
    (match, yr: string, suffix: string) => {
      const words = normalizeNumberString(yr);
      const wordSuffix = suffix === 'წ.' ? 'წელი' : suffix;
      return track(match, `${words} ${wordSuffix}`);
    },
  );

  // 2) Currencies BEFORE number ($1,250 / €50 / £20)
  text = text.replace(/\$\s*(\d[\d,]*(?:\.\d+)?)/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} დოლარი`);
  });
  text = text.replace(/€\s*(\d[\d,]*(?:\.\d+)?)/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} ევრო`);
  });
  text = text.replace(/£\s*(\d[\d,]*(?:\.\d+)?)/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} ფუნტი`);
  });
  text = text.replace(/₾\s*(\d[\d,]*(?:\.\d+)?)/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} ლარი`);
  });

  // 3) Currencies AFTER number (100 ₾ / 50 $ / 20 € / 100%)
  text = text.replace(/(\d[\d,]*(?:\.\d+)?)\s*₾/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} ლარი`);
  });
  text = text.replace(/(\d[\d,]*(?:\.\d+)?)\s*\$/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} დოლარი`);
  });
  text = text.replace(/(\d[\d,]*(?:\.\d+)?)\s*€/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} ევრო`);
  });
  text = text.replace(/(\d[\d,]*(?:\.\d+)?)\s*%/g, (match, num: string) => {
    return track(match, `${normalizeNumberString(num)} პროცენტი`);
  });

  // 4) Numbered symbol №12
  text = text.replace(/№\s*(\d+)/gu, (match, num: string) => {
    return track(match, `ნომერი ${normalizeNumberString(num)}`);
  });

  // 5) Abbreviations (skip the last placeholder entry)
  for (let i = 0; i < ABBREVIATION_RULES.length - 1; i++) {
    const [rx, replacement] = ABBREVIATION_RULES[i];
    if (typeof replacement !== 'string') continue;
    text = text.replace(rx, (match) => track(match, replacement));
  }

  // 6) Standalone integers & decimals (e.g., 1,250 or 3.5 or 2026)
  text = text.replace(/(?<!\p{L})(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?!\p{L})/gu, (match) => {
    const out = normalizeNumberString(match);
    return track(match, out);
  });

  return { text: text.replace(/\s{2,}/g, ' ').trim(), changesCount, changedItems };
}
