import { Link } from "react-router-dom";
import LegalLinks from "@/components/LegalLinks";

// The public /brokers page (docs/SIGNUP_FLOWS_SPEC.md, W-2): what a broker or advisor does here, a sample, and one way in, which is the firm form. It names no PEO, promises no quote and says
// nothing of price (decision W-D3 is open). copy.guard.test.ts holds it to the same rules as the landing page. Its wording is draft until counsel has read it (docs/LEGAL_REVIEW.md), so it is
// not offered to search engines until then (src/data/seo.ts). A partner's link to /brokers?ref=<code> is kept like any other (src/data/intakeSource.ts), which is how a referral reaches here.
const STEPS = [
  {
    title: "One intake instead of three email threads",
    desc: "Your client answers one conversation. You get a certified packet: census, payroll, current costs and the open items, listed rather than buried.",
  },
  {
    title: "Send it to the PEOs you choose",
    desc: "You pick the panel. Each PEO receives the same packet, with the census in its own layout, from your own address.",
  },
  {
    title: "Compare what comes back",
    desc: "Replies and quotes land beside the opportunity they belong to, so a client can see the options in one place.",
  },
  {
    title: "A CRM around it",
    desc: "Contacts, accounts, leads, renewals and tasks, so what you learn in an intake is there at the next renewal.",
  },
];

const BrokersPage = () => (
  <div className="min-h-screen bg-background">
    <main className="px-6 pt-32 pb-20">
      <div className="mx-auto max-w-5xl">
        <header className="text-center mb-12">
          <p className="text-sm font-bold uppercase tracking-widest text-primary mb-3">For brokers and advisors</p>
          <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight mb-4">One intake, one packet, every PEO you choose.</h1>
          <p className="text-muted-foreground text-lg leading-relaxed max-w-2xl mx-auto">
            Nevermore collects the facts a PEO needs to underwrite an employer, once, and sends them in the layout each PEO works from.
          </p>
          <div className="mt-6 flex flex-col items-center gap-3">
            <Link
              to="/firms/new"
              className="inline-flex items-center justify-center min-h-12 px-8 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors"
            >
              Set up your firm
            </Link>
            <Link to="/manuscript/demo" className="font-bold underline underline-offset-4 decoration-2 hover:text-primary transition-colors">
              See a sample packet →
            </Link>
          </div>
        </header>

        <ol className="grid md:grid-cols-2 gap-5 mb-14">
          {STEPS.map((step) => (
            <li key={step.title} className="bg-card border border-border rounded-3xl p-7">
              <h2 className="font-extrabold text-lg mb-2">{step.title}</h2>
              <p className="text-muted-foreground leading-relaxed">{step.desc}</p>
            </li>
          ))}
        </ol>

        <section className="max-w-2xl mx-auto mb-14" aria-label="What happens when you sign up">
          <p className="leading-relaxed mb-3">
            A new firm can work at once. It can't send to a PEO until a Nevermore admin approves it, which is a check of the firm's name and address.
          </p>
          <p className="leading-relaxed mb-3">
            No PEO pays to be listed, ranked or recommended here. You and your client choose which PEOs receive a packet.
          </p>
          <p className="leading-relaxed text-muted-foreground">
            Nevermore is a service of Edgar Allan Advisory. We are not a PEO, an insurance carrier or an insurance agency.
          </p>
        </section>

        <section className="max-w-xl mx-auto text-center" aria-label="Start">
          <Link
            to="/firms/new"
            className="inline-flex items-center justify-center min-h-12 px-8 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors"
          >
            Set up your firm
          </Link>
          <p className="mt-4 text-sm text-muted-foreground">
            <Link to="/join" className="underline underline-offset-4 hover:text-primary">My firm is already here</Link>
          </p>
        </section>
      </div>
    </main>
    <footer className="px-6 pb-10 flex justify-center">
      <LegalLinks compact />
    </footer>
  </div>
);

export default BrokersPage;
