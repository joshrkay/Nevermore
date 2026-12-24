import { Link } from "react-router-dom";
import LegalLinks from "@/components/LegalLinks";
import PeoRequestForm from "@/components/PeoRequestForm";
import { PEO_PARTNER_POINTS } from "@/data/peoPoints";

// The public /peos page (docs/SIGNUP_FLOWS_SPEC.md, W-5 and W-6): what a PEO receives, the neutrality rule, a sample, and a request. A request makes no account, no listing and no
// agreement, and the page says so. It names no PEO and promises no business: copy.guard.test.ts holds it to the same rules as the landing page. Its wording is draft until counsel
// has read it (docs/LEGAL_REVIEW.md), so the page is not offered to search engines until then (src/data/seo.ts). The route puts the navbar over it, as HomeRoute does for the landing page.
const PeosPage = () => (
  <div className="min-h-screen bg-background">
    <main className="px-6 pt-32 pb-20">
      <div className="mx-auto max-w-5xl">
        <header className="text-center mb-12">
          <p className="text-sm font-bold uppercase tracking-widest text-primary mb-3">For PEOs</p>
          <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight mb-4">A packet your underwriters can work from.</h1>
          <p className="text-muted-foreground text-lg leading-relaxed max-w-2xl mx-auto">
            Every packet follows the same layout, whichever PEO the employer chooses to send it to. The facts that usually take three email threads to collect arrive in one document.
          </p>
          <Link to="/manuscript/demo" className="inline-block mt-5 font-bold underline underline-offset-4 decoration-2 hover:text-primary transition-colors">
            See a sample packet →
          </Link>
          <Link to="/standard" className="inline-block mt-5 ml-6 font-bold underline underline-offset-4 decoration-2 hover:text-primary transition-colors">
            Read the standard →
          </Link>
        </header>

        <ul className="grid md:grid-cols-3 gap-5 mb-14">
          {PEO_PARTNER_POINTS.map((item) => (
            <li key={item.title} className="bg-card border border-border rounded-3xl p-7">
              <h2 className="font-extrabold text-lg mb-2">{item.title}</h2>
              <p className="text-muted-foreground leading-relaxed">{item.desc}</p>
            </li>
          ))}
        </ul>

        <section className="max-w-2xl mx-auto mb-14" aria-label="How this works for a PEO">
          <p className="leading-relaxed mb-3">
            No PEO pays to be listed, ranked or recommended here. The employer chooses which PEOs receive its packet.
          </p>
          <p className="leading-relaxed text-muted-foreground">
            Nevermore is a service of Edgar Allan Advisory. We are not a PEO, an insurance carrier or an insurance agency.
          </p>
        </section>

        <section className="max-w-xl mx-auto bg-card border border-border rounded-3xl p-7 md:p-9">
          <h2 className="text-2xl font-extrabold mb-2">Tell us how you want submissions sent</h2>
          <p className="text-muted-foreground leading-relaxed mb-6">
            Tell us who you are and how your desk likes to receive a packet. A request is not a listing, an agreement or an account. A person here reads each one.
          </p>
          <PeoRequestForm />
        </section>
      </div>
    </main>
    <footer className="px-6 pb-10 flex justify-center">
      <LegalLinks compact />
    </footer>
  </div>
);

export default PeosPage;
