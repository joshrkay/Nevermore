import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useFirmAddress } from "@/hooks/useFirmAddress";
import { useOwnedFirms } from "@/hooks/useOwnedFirms";
import { CLIENT_HOME_PATH } from "@/lib/firmHost";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import { motion } from "framer-motion";
import { User, Menu, X } from "lucide-react";

const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, isAnonymous } = useAuth();
  const firm = useFirmAddress();
  const owned = useOwnedFirms();
  const signedIn = !!user && !isAnonymous;
  // Bare domain only. A signed-in person is offered it until they own a firm (null: not known yet, so not offered).
  const workspaceLabel = owned && owned.length > 0 ? "Your firm" : "Your workspace";
  const canSignUpFirm = firm.status === "none" && (signedIn ? owned?.length === 0 : true);
  // An employer's own home (D-2673). Not offered to someone who owns a firm: theirs is the workspace.
  const isClient = signedIn && !(owned && owned.length > 0);
  const location = useLocation();
  const isLanding = location.pathname === "/";

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navLinks = [
    { label: "How It Works", href: isLanding ? "#how-it-works" : "/#how-it-works", isAnchor: true },
    // The three doors (docs/SIGNUP_FLOWS_SPEC.md, W-1): the employer's is the page's own button, a broker's and a PEO's are pages of their own. "For brokers" is offered where
    // "Sign up your firm" was: on the bare domain, to someone with no firm yet. Its button, on /brokers, is the way in.
    ...(canSignUpFirm ? [{ label: "For brokers", href: "/brokers", isAnchor: false }] : []),
    { label: "For PEOs", href: "/peos", isAnchor: false },
    { label: "Sample packet", href: "/manuscript/demo", isAnchor: false },
  ];

  return (
    <motion.nav
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5 }}
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-300 ${
        scrolled || !isLanding ? "bg-background/95 backdrop-blur-md border-b border-border" : "bg-transparent"
      }`}
    >
      <div className="container mx-auto px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <BrandMark className="w-8 h-8 text-primary" />
          <Wordmark className="text-2xl" />
        </Link>

        {/* Desktop */}
        <div className="hidden md:flex items-center gap-8">
          {navLinks.map((link) =>
            link.isAnchor ? (
              <a key={link.label} href={link.href} className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors">
                {link.label}
              </a>
            ) : (
              <Link key={link.label} to={link.href} className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors">
                {link.label}
              </Link>
            )
          )}
          {user ? (
            <Link to="/profile" className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5">
              <User className="w-4 h-4" /> Profile
            </Link>
          ) : null}
          {isClient && (
            <Link to={CLIENT_HOME_PATH} className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors">
              Client portal
            </Link>
          )}
          {signedIn ? (
            <Link to="/advisor" className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors">
              {workspaceLabel}
            </Link>
          ) : (
            <Link to="/login" className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors">
              Sign in
            </Link>
          )}
          <Link
            to="/start"
            className="text-sm font-bold bg-primary text-primary-foreground px-5 py-2.5 rounded-full hover:bg-primary/90 transition-colors"
          >
            Start chatting
          </Link>
        </div>

        {/* Mobile hamburger */}
        <button
          type="button"
          className="md:hidden text-foreground"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div id="mobile-menu" className="md:hidden bg-background border-b border-border px-6 py-4 space-y-3">
          {navLinks.map((link) =>
            link.isAnchor ? (
              <a key={link.label} href={link.href} onClick={() => setMobileOpen(false)} className="block text-sm text-muted-foreground hover:text-foreground">
                {link.label}
              </a>
            ) : (
              <Link key={link.label} to={link.href} onClick={() => setMobileOpen(false)} className="block text-sm text-muted-foreground hover:text-foreground">
                {link.label}
              </Link>
            )
          )}
          {isClient && (
            <Link to={CLIENT_HOME_PATH} onClick={() => setMobileOpen(false)} className="block text-sm text-muted-foreground hover:text-foreground">
              Client portal
            </Link>
          )}
          {signedIn ? (
            <Link to="/advisor" onClick={() => setMobileOpen(false)} className="block text-sm text-muted-foreground hover:text-foreground">
              {workspaceLabel}
            </Link>
          ) : (
            <Link to="/login" onClick={() => setMobileOpen(false)} className="block text-sm text-muted-foreground hover:text-foreground">
              Sign in
            </Link>
          )}
          <Link to="/start" onClick={() => setMobileOpen(false)} className="block text-sm font-bold text-primary">
            Start chatting →
          </Link>
        </div>
      )}
    </motion.nav>
  );
};

export default Navbar;
