// Run: node supabase/functions/submit-inquiry/spam.test.ts
// Made-up messages only (no real inquiries). Every customer message must get through.
import { scoreInquiry } from './spam.ts'

const adverts: { name: string; message: string }[] = [
  { name: 'SellAgentAI.com', message: 'Hi there,\n\nI came across your website and wanted to share something. SellAgentAI is an AI sales agent that answers every lead in seconds, books appointments and follows up 24/7. Contractors using it get 3x more leads booked.\n\nStart your free trial today, no credit card required: https://sellagentai.com/start\n\nNot interested? Reply "stop" to unsubscribe.' },
  { name: 'Ryan from RankBoost', message: 'Hello,\n\nYour website is not showing on the first page of Google for "water damage Toronto". Our SEO team can get you ranking #1 with high-authority backlinks and guest posts. Would you like a free SEO audit?\n\nBest,\nRyan' },
  { name: 'Olivia Carter', message: 'Hi, I hope this email finds you well. We are a web design agency and we build websites that convert. Your site could look more modern. We redesign your site in 7 days and help you grow your business. Can I send you a quote? www.pixelcraft-studio.co' },
  { name: 'Business Funding Team', message: 'Congratulations! Your business is pre-approved for up to $250,000 in business funding. Working capital in 24 hours, no paperwork. Apply now: https://fastcap.example/apply\nTo stop receiving these messages reply REMOVE.' },
  { name: 'Lucky Spin', message: 'Win big at the best online casino 🎰 Get 200 free spins and bitcoin bonuses! <a href="https://spin.example">Play now</a> <a href="https://spin.example/bonus">Claim bonus</a>' },
  { name: 'Mark | Growth Partners', message: 'Restoration companies we work with are getting 40+ exclusive leads a month for water damage and mould jobs in Toronto.\n\n✅ Pay per lead\n✅ No contracts\n🚀 Exclusive territory\n📈 Increase your revenue fast\n💰 Risk-free first month\n\nBook a 15-minute call: https://calendly.example/mark' },
  { name: 'Priya S.', message: 'Hi! I noticed your website does not have a chatbot. Our AI receptionist answers calls and chats, so you never miss a lead again. Want a free demo this week? Book here https://bookdemo.example and see pricing https://bookdemo.example/pricing' },
  { name: 'Daniel', message: 'We help restoration contractors automate your follow-ups with an AI agent. Our clients see more bookings within 30 days. Reply with YES and I will send a 2-minute video. If you do not want to hear from me again, just reply unsubscribe.' },
  { name: 'www.toplistings-pro.net', message: 'Get your business listed on 50 directories. Boost your sales and google rankings. Special offer this week only. https://toplistings-pro.net' },
  { name: 'Crypto Desk', message: 'Exclusive investment opportunity in a new cryptocurrency. Our trading signals return 30% a month. Join https://t.example/cryptodesk https://t.example/vip https://t.example/join' },
  { name: 'Hannah Moore', message: 'Hello, I am reaching out because our digital marketing agency specializes in lead generation for home service businesses. We run Google Ads campaigns and social media marketing that bring qualified leads. Free strategy call?' },
  { name: 'Alex', message: 'Need more customers? We offer white-label SEO, PPC and web design services for contractors. 100% money-back guarantee. Visit https://growthhub.example or opt out by replying NO.' },
]

const customers: { name: string; message: string }[] = [
  { name: 'Michael Brennan', message: 'Pipe burst in the upstairs bathroom, water coming through the kitchen ceiling. Need someone ASAP.' },
  { name: 'Fatima Al-Sayed', message: 'Noticed mould in the basement cold cellar. Looking for an inspection and a free quote please.' },
  { name: 'Greg Patterson', message: 'Insurance approved the rebuild after a fire in our garage. Need a contractor that works with adjusters. Claim number AV-77812.' },
  { name: 'Sandra Liu', message: 'Hi, can I get a free estimate for drywall repair? 45 Elm Street, Markham. Thanks!' },
  { name: 'Tom Becker', message: 'Sewer backed up into the basement last night. Is someone available today? Call me at 416-555-0101.' },
  { name: 'Angela Rossi — Brookfield Property Management', message: 'Good afternoon,\n\nWe manage a 120-unit condo at 200 Front St W, Toronto. A unit on the 14th floor had a leak that damaged two units below. Could you send someone for an assessment this week?\n\nAngela Rossi\nProperty Manager\nwww.brookfieldpm.example' },
  { name: 'Raj Patel', message: 'Hello, I paid the deposit last week but have not received the invoice INV-1007. Could you resend it? Thanks.' },
  { name: 'Chris O\'Neil', message: 'Storm took off some shingles and now the roof is leaking. Here are photos: https://photos.app.goo.gl/abc123 and https://drive.google.com/file/d/xyz' },
  { name: 'Maria Gonzalez', message: 'How much would it cost to redo a small bathroom? Our house is in Brampton. Do you offer financing?' },
  { name: 'Ken', message: 'Free quote for basement reno please' },
  { name: 'Lisa Wong', message: 'Smoke damage from a kitchen fire 😞\n\n🔥 Kitchen cabinets burnt\n💨 Smell all over the house\n🧱 Walls black\n🛋️ Couch ruined\n\nPlease help, insurance said to call a restoration company.' },
  { name: 'Dr. Amir Haddad', message: 'Our dental clinic in Oakville had a water leak over the weekend. The AI assistant on our phone system took a message from your office but nobody called back. Please call me about an estimate.' },
  { name: 'Jenna Smith', message: 'I came across your website while looking for mould remediation. Is a site visit free? We are in Vaughan.' },
  { name: 'Owen', message: 'Hi there, what are your hours? Want to talk to someone about a renovation for our cottage.' },
  { name: 'Patrick Lee', message: 'Our tenant reported a musty smell and some black spots on the ceiling. Can you come take a look? Unit 5, 88 Queen St E.' },
  { name: 'Natalie Brooks', message: 'Hello, I found your company on Google. Our home had a flood. Can you send me information on your services and pricing? My contractor\'s site is www.brooksbuild.example if you need it.' },
  { name: 'Victor Hugo', message: 'Following up on our project at 12 Lakeshore Rd. When is the crew coming back to finish the flooring?' },
  { name: 'Emma', message: 'Hi, need help. Water everywhere.' },
]

let failed = 0
const row = (kind: string, n: string, r: ReturnType<typeof scoreInquiry>) =>
  `${r.spam ? 'SPAM' : 'ok  '}  ${String(r.score).padStart(3)}  ${kind} ${n.slice(0, 34).padEnd(34)} ${r.reasons.join(' · ')}${r.customer.length ? `  [customer: ${r.customer.join(', ')}]` : ''}`

for (const a of adverts) {
  const r = scoreInquiry(a)
  console.log(row('AD  ', a.name, r))
  if (!r.spam) failed++
}
for (const c of customers) {
  const r = scoreInquiry(c)
  console.log(row('REAL', c.name, r))
  if (r.spam) failed++
}
// One weak sign alone is never enough
for (const solo of ['Check out https://example.com', 'Unsubscribe', 'We offer SEO', 'SEO SEO SEO backlinks guest posts domain authority']) {
  const r = scoreInquiry({ name: 'Solo', message: solo })
  console.log(row('SOLO', solo, r))
  if (r.spam) failed++
}
console.log(failed ? `\n${failed} FAILED` : `\nAll ${adverts.length} adverts filtered, all ${customers.length} customers through, single signs never enough.`)
if (failed) process.exit(1)
