/**
 * Customer names in English and Arabic.
 *
 * Every customer has both (client, 2026-12-25): when no Arabic is given, it is spelled out
 * from the English. Done here rather than by a translation service, so a customer's name
 * never leaves the system. A name is not translated but respelled, and Latin spelling loses
 * what Arabic needs (Saeed and Said, long and short vowels), so common names come from a
 * list and only the rest are worked out letter by letter. Staff can always correct it.
 */

const KNOWN: Record<string, string> = {
  aaliyah: "عالية", abbas: "عباس", abdallah: "عبدالله", abdel: "عبد", abdul: "عبد", abdulaziz: "عبدالعزيز",
  abdulla: "عبدالله", abdullah: "عبدالله", abdulrahman: "عبدالرحمن", abdurrahman: "عبدالرحمن", abdelrahman: "عبدالرحمن",
  abu: "أبو", adam: "آدم", adel: "عادل", adil: "عادل", adnan: "عدنان", ahmad: "أحمد", ahmed: "أحمد",
  aisha: "عائشة", ayesha: "عائشة", alaa: "علاء", ali: "علي", alia: "علياء", amal: "أمل", amina: "أمينة",
  amir: "أمير", ammar: "عمار", amr: "عمرو", anas: "أنس", asma: "أسماء", ayman: "أيمن", aziz: "عزيز",
  badr: "بدر", bilal: "بلال", bin: "بن", bint: "بنت", daniel: "دانيال", david: "ديفيد", dina: "دينا",
  ebrahim: "إبراهيم", eman: "إيمان", essa: "عيسى", fahad: "فهد", fahd: "فهد", faisal: "فيصل", farah: "فرح",
  faris: "فارس", fares: "فارس", fatema: "فاطمة", fatima: "فاطمة", fatma: "فاطمة", george: "جورج",
  haddad: "حداد", hadi: "هادي", hala: "هالة", hamad: "حمد", hamdan: "حمدان", hamid: "حامد", hamza: "حمزة",
  hana: "هناء", hani: "هاني", hasan: "حسن", hassan: "حسن", hashimi: "هاشمي", hessa: "حصة", hind: "هند",
  huda: "هدى", hussain: "حسين", hussein: "حسين", ibrahim: "إبراهيم", iman: "إيمان", imran: "عمران",
  ismail: "إسماعيل", jaber: "جابر", jamal: "جمال", jasim: "جاسم", jassim: "جاسم", john: "جون", joseph: "جوزيف",
  karim: "كريم", kareem: "كريم", khaled: "خالد", khalid: "خالد", khalifa: "خليفة", khalil: "خليل", khan: "خان",
  kumar: "كومار", laila: "ليلى", layla: "ليلى", leila: "ليلى", latifa: "لطيفة", maha: "مها", mahmoud: "محمود",
  maktoum: "مكتوم", mansoor: "منصور", mansour: "منصور", mansoori: "منصوري", mansouri: "منصوري", maria: "ماريا",
  mariam: "مريم", maryam: "مريم", marri: "مري", marwan: "مروان", mary: "ماري", mazrouei: "مزروعي",
  michael: "مايكل", mohamed: "محمد", mohammad: "محمد", mohammed: "محمد", muhammad: "محمد", mona: "منى",
  mubarak: "مبارك", mustafa: "مصطفى", nadia: "نادية", nahyan: "نهيان", nasser: "ناصر", nasir: "ناصر",
  noor: "نور", nour: "نور", noora: "نورة", noura: "نورة", nouri: "نوري", nuaimi: "نعيمي", omar: "عمر",
  umar: "عمر", osama: "أسامة", othman: "عثمان", qasim: "قاسم", qassim: "قاسم", rahman: "رحمن", rami: "رامي",
  rana: "رنا", rania: "رانيا", rashed: "راشد", rashid: "راشد", raja: "راجا", rauf: "رؤوف", reem: "ريم",
  saad: "سعد", saeed: "سعيد", said: "سعيد", salah: "صلاح", saleh: "صالح", salem: "سالم", salim: "سالم",
  salma: "سلمى", salman: "سلمان", samir: "سمير", sami: "سامي", sara: "سارة", sarah: "سارة", saud: "سعود",
  shamsi: "شامسي", sheikha: "شيخة", singh: "سينغ", suhail: "سهيل", sultan: "سلطان", tarek: "طارق", tariq: "طارق",
  // Emirati family names, which staff here type more than any others.
  ameri: "عامري", balushi: "بلوشي", blooshi: "بلوشي", dhaheri: "ظاهري", falasi: "فلاسي", hammadi: "حمادي",
  hosani: "حوسني", kaabi: "كعبي", ketbi: "كتبي", marzooqi: "مرزوقي", marzouqi: "مرزوقي", mazroui: "مزروعي",
  mehairi: "مهيري", muhairi: "مهيري", mheiri: "مهيري", neyadi: "نيادي", qasimi: "قاسمي", qassimi: "قاسمي",
  qubaisi: "قبيسي", rashidi: "راشدي", remeithi: "رميثي", shehhi: "شحي", suwaidi: "سويدي", tayer: "طاير",
  waleed: "وليد", walid: "وليد", yasser: "ياسر", yasmin: "ياسمين", yousef: "يوسف", youssef: "يوسف",
  yousif: "يوسف", yusuf: "يوسف", zaabi: "زعابي", zainab: "زينب", zayed: "زايد", zaid: "زيد", ziad: "زياد",
};

/** Longest first, so "sh" is not read as "s" then "h". */
const LETTERS: ReadonlyArray<readonly [string, string]> = [
  ["tch", "تش"], ["sch", "ش"],
  ["kh", "خ"], ["gh", "غ"], ["sh", "ش"], ["ch", "تش"], ["th", "ث"], ["dh", "ذ"], ["ph", "ف"], ["ck", "ك"],
  ["oo", "و"], ["ou", "و"], ["ee", "ي"], ["ea", "ي"], ["ie", "ي"], ["ei", "ي"], ["ai", "اي"], ["ay", "اي"],
  ["uw", "و"], ["au", "او"], ["aw", "او"], ["aa", "ا"],
  ["a", "ا"], ["b", "ب"], ["c", "ك"], ["d", "د"], ["e", "ي"], ["f", "ف"], ["g", "ج"], ["h", "ه"], ["i", "ي"],
  ["j", "ج"], ["k", "ك"], ["l", "ل"], ["m", "م"], ["n", "ن"], ["o", "و"], ["p", "ب"], ["q", "ق"], ["r", "ر"],
  ["s", "س"], ["t", "ت"], ["u", "و"], ["v", "ف"], ["w", "و"], ["x", "كس"], ["y", "ي"], ["z", "ز"],
];

function spell(word: string): string {
  const letters = word.replace(/([b-df-hj-np-tv-z])\1/g, "$1");
  let out = "";
  let rest = letters;

  // Arabic does not start a word on a bare vowel: it is carried by an alef.
  const opening = /^(?:ee|ea|ei|ie|i|e)/.exec(rest)?.[0];
  if (opening) {
    out = opening === "e" ? "إ" : "إي";
    rest = rest.slice(opening.length);
  } else if (/^[ou]/.test(rest)) {
    out = "أو";
    rest = rest.replace(/^(?:oo|ou|o|u)/, "");
  } else if (/^a(?![aiuwy])/.test(rest)) {
    out = "أ";
    rest = rest.slice(1);
  }

  while (rest !== "") {
    // A short "e" inside or at the end of a word is not written.
    if (/^e(?![aei])/.test(rest)) {
      rest = rest.slice(1);
      continue;
    }
    const match = LETTERS.find(([latin]) => rest.startsWith(latin));
    out += match?.[1] ?? "";
    rest = rest.slice(match?.[0].length ?? 1);
  }
  return out;
}

const ARABIC = /[\u0600-\u06FF]/;

export function hasArabic(value: string): boolean {
  return ARABIC.test(value);
}

/** An English name in Arabic letters. Words already in Arabic are kept as they are. */
export function toArabicName(name: string): string {
  const words = name.trim().split(/[\s-]+/).filter(Boolean);
  let out = "";
  let joinNext = false;

  for (const word of words) {
    if (hasArabic(word)) {
      out += `${out && !joinNext ? " " : ""}${word}`;
      joinNext = false;
      continue;
    }
    const plain = word.normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase();
    if (plain === "") continue;

    // "Al Marri" is one word in Arabic: المري.
    const article = (plain === "al" || plain === "el") && words.length > 1;
    const fused = /^(?:al|el)(.{3,})$/.exec(plain);
    const arabic = article
      ? "ال"
      : (KNOWN[plain] ?? (fused && KNOWN[fused[1]!] ? `ال${KNOWN[fused[1]!]}` : spell(plain)));

    out += `${out && !joinNext ? " " : ""}${arabic}`;
    joinNext = article;
  }
  return out;
}

export interface CustomerNames {
  firstName: string;
  lastName: string | null;
  fullName: string;
  firstNameAr: string;
  lastNameAr: string | null;
  fullNameAr: string;
}

const tidy = (value: string | null | undefined) => (value ?? "").trim().replace(/\s+/g, " ");

/** Every form of a customer's name, from what was typed. Blank Arabic parts are filled in. */
export function customerNames(input: {
  firstName: string;
  lastName?: string | null;
  firstNameAr?: string | null;
  lastNameAr?: string | null;
}): CustomerNames {
  const firstName = tidy(input.firstName);
  const lastName = tidy(input.lastName);
  const firstNameAr = tidy(input.firstNameAr) || toArabicName(firstName);
  const lastNameAr = tidy(input.lastNameAr) || toArabicName(lastName);
  return {
    firstName,
    lastName: lastName || null,
    fullName: [firstName, lastName].filter(Boolean).join(" "),
    firstNameAr,
    lastNameAr: lastNameAr || null,
    fullNameAr: [firstNameAr, lastNameAr].filter(Boolean).join(" "),
  };
}

/** One name in a single box, as a lead has it: the first word, then the rest. */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const [firstName = "", ...rest] = tidy(fullName).split(" ");
  return { firstName, lastName: rest.join(" ") };
}
