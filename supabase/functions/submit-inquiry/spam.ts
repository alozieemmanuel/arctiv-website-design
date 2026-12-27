// Advert / spam scoring for website contact-form inquiries.
//
// Every advert sign adds points; every "real customer" sign takes points away. A message is
// filed as spam only when the total reaches SPAM_THRESHOLD *and* at least two different advert
// signs were found, so one weak sign on its own can never send a message to Spam.
// Plain TypeScript with no imports, so it runs in the edge function and in local tests.

export const SPAM_THRESHOLD = 5

export interface SpamCheck {
  score: number
  spam: boolean
  /** Short, human reasons shown in the dashboard's Spam tab (strongest first). */
  reasons: string[]
  /** Customer signs that lowered the score. */
  customer: string[]
}

type Sign = [label: string, pattern: RegExp, points: number]

// Words a homeowner or property manager uses with a construction company. Removed before the
// advert checks so "free quote" or "free estimate" can never count against anyone.
const CUSTOMER_FREEBIES = /\bfree\s+(quotes?|estimates?|inspections?|assessments?|consultations?|site visits?)\b/gi

const AD_SIGNS: Sign[] = [
  ['Offers SEO or backlinks', /\b(seo|backlinks?|link[- ]building|guest[- ]posts?|guest posting|domain authority|first page of google|page (one|1) of google|rank(ing)? (higher|#?1|first|on google|in google)|google rankings?|search engine optimi[sz]ation|organic traffic)\b/i, 3],
  ['Sells web design or marketing', /\b(web ?(site)? ?(design|development|redesign)|redesign(ing)? your (web)?site|(digital|online|internet|social media|email) marketing|marketing (agency|services|team|campaigns?)|lead[- ]gen(eration)?|ppc|google ads (management|campaigns?|experts?)|facebook ads|(we|i) (build|design|create|develop) (websites|apps|mobile apps)|app development|white[- ]label)\b/i, 3],
  ['Sells chatbots or AI agents', /\b(chat ?bots?|ai[- ](agents?|assistants?|receptionists?|voice (agents?|assistants?)|sales (agents?|reps?)|employees?|chat|automation|powered)|virtual (assistants?|receptionists?)|answering service|automate your (business|sales|leads|follow[- ]ups?|calls|bookings))\b/i, 3],
  ['Promises more leads or sales', /\b(more (leads|customers|clients|sales|calls|bookings|jobs|appointments|revenue)|increase (your )?(sales|revenue|leads|traffic|conversions|bookings)|grow your (business|company|revenue|sales)|boost (your )?(sales|business|revenue|leads|traffic)|(double|triple|10x) your|qualified leads|exclusive leads|never miss (a|another) (lead|call))\b/i, 3],
  ['Free trial, demo or "no credit card"', /\b(free trial|no credit card|risk[- ]free|money[- ]back guarantee|limited[- ]time (offer|deal)|special (offer|promotion|discount)|act now|book a (free |quick )?demo|schedule a (free |quick )?demo|free (demo|audit|website audit|seo audit|strategy (call|session)|analysis)|\d+[- ]minute (call|demo|chat))\b/i, 3],
  ['Business loan offer', /\b(business (loans?|funding|financing|capital|line of credit|credit cards?)|merchant cash advance|working capital|funding options for your business|pre-?approved for (up to )?\$|sba loans?)\b/i, 3],
  ['Casino or crypto', /\b(casino|crypto(currency|currencies)?|bitcoin|btc|ethereum|forex|binary options|betting|gambling|nfts?|investment opportunit(y|ies)|trading signals)\b/i, 3],
  ['Has an unsubscribe line', /\b(unsubscribe|opt[- ]out|reply (with )?["'“]?(stop|remove|no|unsubscribe)\b|to stop receiving|remove you from (my|our) (list|database)|don'?t want to hear from (me|us))/i, 3],
  ['Sales-pitch wording', /\b(i came across your (website|site|business|company|listing|profile)|i (noticed|was checking|was looking at|visited|reviewed) your (website|site|google)|we (help|work with) (businesses|companies|contractors|restoration (companies|businesses|contractors))|your (website|site) (is not|isn'?t|is missing|doesn'?t|does not|could look|needs)|(restoration|home service|contracting) (companies|businesses|contractors) (we work with|like yours)|(companies|businesses|contractors) like yours|partner with you|our (agency|team of experts)|i'?m reaching out (to|because|regarding)|hope this (email|message|note) finds you)\b/i, 1],
]

const CUSTOMER_SIGNS: Sign[] = [
  ['Names one of our services', /\b(water damage|flood(ing|ed)?|leak(s|ing|ed|y)?|burst pipe|pipe burst|fire|smoke|soot|mou?ld(y)?|sewage|sewer|back[- ]?up|storm|roof|basement|drying|dehumidif\w*|restor(e|ation)|renovat(e|ion|ions|ing)|reno|reconstruct(ion)?|rebuild|remodel\w*|repairs?|drywall|ceiling|floor(ing|s)?|kitchen|bathroom|insurance claim|adjuster|asbestos|demolition|contents|odou?r|general contract(ing|or))\b/i, -3],
  ['Asks for a quote or site visit', /\b(quotes?|estimates?|site visit|inspect(ion)?|assess(ment)?|come (by|out|over|and (see|look|take a look))|take a look|how much (would|will|does|is|to)|cost to|price for|pricing for|call me|give me a call|reach me at|available (to come|this week|tomorrow|today|on))\b/i, -3],
  ['Describes a job or location', /(\b\d{1,5}\s+[a-z0-9.' ]{2,30}\s(st|street|ave|avenue|rd|road|dr|drive|cres|crescent|blvd|boulevard|ct|court|ln|lane|way|pl|place|trail|circle|pkwy|parkway|hwy)\b|\b(my|our) (house|home|unit|condo|basement|property|place|building|office|store|kitchen|bathroom|garage|attic|cottage|tenant)\b|\b(toronto|mississauga|brampton|vaughan|markham|richmond hill|oakville|burlington|etobicoke|scarborough|north york|ajax|pickering|whitby|oshawa|milton|hamilton|newmarket|aurora|caledon|thornhill|woodbridge|concord|stouffville|gta)\b)/i, -2],
  ['Mentions an invoice or job', /\b(invoice|receipt|inv-\d+|est-\d+|ar-\d{2}-\d+|deposit|(my|our) (job|project|claim)|claim (number|#|no)|payment for|balance owing)\b/i, -2],
]

const MAX_CUSTOMER_CREDIT = -6
// Adverts aimed at restoration companies mention our own services ("water damage leads in Toronto").
// Once two different strong advert topics are present, customer words can only take off this much.
const PITCH_CUSTOMER_CREDIT = -2
const LINK = /(https?:\/\/|www\.)[^\s<>"']+/gi
const HTML_LINK = /<a\s[^>]*href|\[url=|\[link=|<\/a>/i
const WEBSITE_NAME = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ai|co|biz|info|xyz|agency|tech|app|online|site|store|us|ca|uk)\b)/i
const EMOJI = /\p{Extended_Pictographic}/gu
const BULLET_LINE = /^\s*([-*•●▪➤►→✓✔✅☑]|\p{Extended_Pictographic}|\d{1,2}[.)])\s*\S/u

export function scoreInquiry(i: { name?: string | null; message?: string | null }): SpamCheck {
  const name = String(i.name ?? '')
  const raw = String(i.message ?? '')
  const text = `${name}\n${raw}`.replace(CUSTOMER_FREEBIES, ' ')
  const found: [string, number][] = []

  for (const [label, re, pts] of AD_SIGNS) if (re.test(text)) found.push([label, pts])
  const strongTopics = found.filter(([, p]) => p >= 3).length

  if (WEBSITE_NAME.test(name)) found.push(['Name is a website address', 3])

  const links = (raw.match(LINK) ?? []).length
  if (links >= 3) found.push([`${links} links`, 3])
  else if (links === 2) found.push(['2 links', 2])
  else if (links === 1) found.push(['Has a link', 1])

  if (HTML_LINK.test(raw)) found.push(['Pasted HTML links', 3])

  const bullets = raw.split(/\r?\n/).filter((l) => BULLET_LINE.test(l)).length
  const emojis = (raw.match(EMOJI) ?? []).length
  if (bullets >= 4 && emojis >= 3) found.push(['Long bullet list with emojis', 2])

  // Only the visitor's own words count: the service dropdown is picked by adverts too.
  const customerText = raw.replace(CUSTOMER_FREEBIES, (m) => `${m} quote`)
  const customer: string[] = []
  let credit = 0
  for (const [label, re, pts] of CUSTOMER_SIGNS) {
    if (re.test(customerText)) {
      customer.push(label)
      credit += pts
    }
  }
  credit = Math.max(credit, strongTopics >= 2 ? PITCH_CUSTOMER_CREDIT : MAX_CUSTOMER_CREDIT)

  const adPoints = found.reduce((s, [, p]) => s + p, 0)
  const score = adPoints + credit
  const spam = score >= SPAM_THRESHOLD && found.length >= 2
  const reasons = found.sort((a, b) => b[1] - a[1]).map(([l]) => l)
  return { score, spam, reasons, customer }
}
