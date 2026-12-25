import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Route, RouterProvider } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/useAuth";
import UserBoundary from "@/components/UserBoundary";
import ErrorBoundary from "./components/ErrorBoundary";
import AuthRedirectGate from "./components/AuthRedirectGate";
import PageMeta from "./components/PageMeta";
import RequireAuth from "./components/RequireAuth";
import RequireFirm, { RequirePlatformAdmin } from "./components/RequireFirm";
import FirmAddressGate from "./components/FirmAddressGate";
import { FirmAddressProvider } from "@/hooks/useFirmAddress";
import IntakeConsentGate from "./components/chamber/IntakeConsentGate";
import HomeRoute from "./components/HomeRoute";
import Navbar from "./components/Navbar";
import { AppLook } from "./components/AppLook";
import { BackgroundRoutes } from "./components/newquote/BackgroundRoutes";
import WorkspaceShell from "./components/workspace/WorkspaceShell";
import AuthPage from "./pages/AuthPage";
import AuthCallbackPage from "./pages/AuthCallbackPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import ChamberPage from "./pages/ChamberPage";
import ProfilePage from "./pages/ProfilePage";
import NotFound from "./pages/NotFound";

// jsPDF and html2canvas are only needed here, so keep them out of the main bundle.
const ManuscriptPage = lazy(() => import("./pages/ManuscriptPage"));
// The firm's console is only for its members; keep it out of the prospect's bundle.
const PeosPage = lazy(() => import("./pages/PeosPage"));
const StandardPage = lazy(() => import("./pages/StandardPage"));
const BrokersPage = lazy(() => import("./pages/BrokersPage"));
const BrokerSignInPage = lazy(() => import("./pages/BrokerSignInPage"));
const BrokerCallbackPage = lazy(() => import("./pages/BrokerCallbackPage"));
const BundleLinkPage = lazy(() => import("./pages/BundleLinkPage"));
const PeoPortalPage = lazy(() => import("./pages/PeoPortalPage"));
const FileLinkPage = lazy(() => import("./pages/FileLinkPage"));
const SecondFactorPage = lazy(() => import("./pages/SecondFactorPage"));
const AdvisorDashboardPage = lazy(() => import("./pages/advisor/AdvisorDashboardPage"));
const AdvisorSubmissionPage = lazy(() => import("./pages/advisor/AdvisorSubmissionPage"));
const AccountsPage = lazy(() => import("./pages/accounts/AccountsPage"));
const LeadsPage = lazy(() => import("./pages/leads/LeadsPage"));
const InboxPage = lazy(() => import("./pages/inbox/InboxPage"));
const HomePage = lazy(() => import("./pages/home/HomePage"));
const ImportPage = lazy(() => import("./pages/import/ImportPage"));
const PreCheckPage = lazy(() => import("./pages/precheck/PreCheckPage"));
const ReportsPage = lazy(() => import("./pages/reports/ReportsPage"));
const QuotesPage = lazy(() => import("./pages/quotes/QuotesPage"));
const ClientHomePage = lazy(() => import("./pages/ClientHomePage"));
const AccountPage = lazy(() => import("./pages/accounts/AccountPage"));
const ContactPage = lazy(() => import("./pages/contacts/ContactPage"));
const LeadPage = lazy(() => import("./pages/leads/LeadPage"));
const OpportunityPage = lazy(() => import("./pages/opportunities/OpportunityPage"));
const QuotePage = lazy(() => import("./pages/quotes/QuotePage"));
const AdvisorOutboxPage = lazy(() => import("./pages/advisor/AdvisorOutboxPage"));
const AdvisorFunnelPage = lazy(() => import("./pages/advisor/AdvisorFunnelPage"));
const AdvisorPartnersPage = lazy(() => import("./pages/advisor/AdvisorPartnersPage"));
const AdvisorPeosPage = lazy(() => import("./pages/advisor/AdvisorPeosPage"));
const AdvisorHeldMailPage = lazy(() => import("./pages/advisor/AdvisorHeldMailPage"));
const AdvisorMailboxPage = lazy(() => import("./pages/advisor/AdvisorMailboxPage"));
const AdvisorActivityPage = lazy(() => import("./pages/advisor/AdvisorActivityPage"));
const AdvisorSettingsPage = lazy(() => import("./pages/advisor/AdvisorSettingsPage"));
const AdvisorMembersPage = lazy(() => import("./pages/advisor/AdvisorMembersPage"));
const AdvisorFirmsPage = lazy(() => import("./pages/advisor/AdvisorFirmsPage"));
const AdvisorPeoRequestsPage = lazy(() => import("./pages/advisor/AdvisorPeoRequestsPage"));
const SignUpFirmPage = lazy(() => import("./pages/SignUpFirmPage"));
const JoinFirmPage = lazy(() => import("./pages/JoinFirmPage"));
const IntakeInvitePage = lazy(() => import("./pages/IntakeInvitePage"));
const FirmInvitationsPage = lazy(() => import("./pages/FirmInvitationsPage"));
const ChooseFirmPage = lazy(() => import("./pages/ChooseFirmPage"));
// Read rarely, so kept out of the main bundle too.
const PrivacyPage = lazy(() => import("./pages/PrivacyPage"));
const TermsPage = lazy(() => import("./pages/TermsPage"));

const queryClient = new QueryClient();

const AppRoutes = () => (
  <>
          {/* The title, description and robots rule of the page at this address (src/data/seo.ts). */}
          <PageMeta />
          <AppLook />
          <ErrorBoundary>
            <Suspense fallback={null}>
              <AuthRedirectGate>
              <FirmAddressGate>
              <BackgroundRoutes>
                <Route path="/" element={<HomeRoute />} />
                <Route path="/login" element={<AuthPage />} />
                <Route path="/auth/callback" element={<AuthCallbackPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/firms/new" element={<SignUpFirmPage />} />
                <Route path="/join" element={<JoinFirmPage />} />
                {/* The link in a broker's invitation to finish and certify an intake (slice 5.3): the secret is after the #, and the database decides who may take the intake over. */}
                <Route path="/intake-invite" element={<IntakeInvitePage />} />
                {/* The existing intake (Lenore and the tabs) opened by a member of the firm on an intake the firm started (slice 5.3, D-1751): New quote's step 2 (slice 5.5) is this chamber, and it has
                    no menu to put around it. The employer's agreement is the employer's, so no consent gate; the database decides who may enter answers there. */}
                <Route path="/client-intake/:intakeId" element={<RequireFirm><ChamberPage /></RequireFirm>} />
                <Route path="/choose-firm" element={<ChooseFirmPage />} />
                <Route path="/broker/sign-in" element={<BrokerSignInPage />} />
                <Route path="/broker/callback" element={<BrokerCallbackPage />} />
                {/* Nothing of the Chamber opens until the account has agreed to how intake information is used. */}
                <Route path="/start" element={<RequireAuth><IntakeConsentGate><ChamberPage /></IntakeConsentGate></RequireAuth>} />
                <Route path="/client" element={<ClientHomePage />} />
                <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
                {/* The PEO door (W-5, W-6): what a PEO receives and a request that makes no account. Its form posts to the peo-request function. */}
                <Route path="/brokers" element={<><Navbar /><BrokersPage /></>} />
                <Route path="/peos" element={<><Navbar /><PeosPage /></>} />
                <Route path="/standard" element={<><Navbar /><StandardPage /></>} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                {/* The bundle link a PEO opens (ADR 0003): no sign-in, the edge function checks the token. */}
                <Route path="/b/:token" element={<BundleLinkPage />} />
                <Route path="/f" element={<FileLinkPage />} />
                {/* The PEO portal (#87): the page signs an underwriter in with an emailed code; the database decides what they read, and answers nothing while it is off. */}
                <Route path="/portal" element={<PeoPortalPage />} />
                <Route path="/manuscript" element={<ManuscriptPage />} />
                <Route path="/manuscript/demo" element={<ManuscriptPage demo />} />
                {/* A submission by its File ID; row security decides who may read it. */}
                <Route path="/manuscript/:reference" element={<ManuscriptPage />} />
                <Route path="/advisor/second-factor" element={<SecondFactorPage />} />
                {/* The workspace: one layout route puts the firm guard and the menu around every member page, which keep their
                    /advisor paths (D-37). A page that needs more than membership asks for it inside (as="owner"). */}
                <Route element={<RequireFirm><WorkspaceShell /></RequireFirm>}>
                  {/* Home (CRM-H1): the first page a member of a firm opens. The Submissions queue keeps its address. */}
                  <Route path="/home" element={<HomePage />} />
                  {/* Import (CRM-X4.1): an owner or a lead brings a book in from a CSV. */}
                  <Route path="/import" element={<ImportPage />} />
                  {/* Reports (BR-6.1, CRM-R1.1): the pipeline, quotes by market, won and lost, renewals and commission. */}
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/pre-check" element={<PreCheckPage />} />
                  <Route path="/advisor" element={<AdvisorDashboardPage />} />
                  <Route path="/advisor/submissions/:id" element={<AdvisorSubmissionPage />} />
                  <Route path="/inbox" element={<InboxPage />} />
                  <Route path="/quotes" element={<QuotesPage />} />
                  <Route path="/leads" element={<LeadsPage />} />
                  <Route path="/leads/:id" element={<LeadPage />} />
                  <Route path="/accounts" element={<AccountsPage />} />
                  <Route path="/accounts/:id" element={<AccountPage />} />
                  <Route path="/contacts/:id" element={<ContactPage />} />
                  <Route path="/opportunities/:id" element={<OpportunityPage />} />
                  {/* A quote is a quote request (D-185): its page, from the quotes panel, the submission and the menu search (CRM-Q3.2). */}
                  <Route path="/quotes/:quoteRequestId" element={<QuotePage />} />
                  {/* New quote is drawn by the shell (NewQuoteHost), over the page it was opened from or, opened alone, by itself (D-1709): these routes draw nothing. */}
                  <Route path="/new-quote" element={null} />
                  <Route path="/new-quote/:opportunityId" element={null} />
                  <Route path="/advisor/outbox" element={<AdvisorOutboxPage />} />
                  <Route path="/advisor/funnel" element={<AdvisorFunnelPage />} />
                  <Route path="/advisor/partners" element={<AdvisorPartnersPage />} />
                  <Route path="/advisor/peos" element={<AdvisorPeosPage />} />
                  <Route path="/advisor/mailbox" element={<AdvisorMailboxPage />} />
                  <Route path="/advisor/activity" element={<RequireFirm as="owner" allowSupport><AdvisorActivityPage /></RequireFirm>} />
                  <Route path="/advisor/members" element={<RequireFirm as="owner" allowSupport ownersOnly="see and change its members"><AdvisorMembersPage /></RequireFirm>} />
                  <Route path="/firm/invitations" element={<FirmInvitationsPage />} />
                  <Route path="/settings" element={<AdvisorSettingsPage />} />
                </Route>
                {/* The platform's own pages stay outside the workspace, with the console header. */}
                <Route path="/advisor/held" element={<RequirePlatformAdmin><AdvisorHeldMailPage /></RequirePlatformAdmin>} />
                <Route path="/advisor/firms" element={<RequirePlatformAdmin><AdvisorFirmsPage /></RequirePlatformAdmin>} />
                <Route path="/advisor/peo-requests" element={<RequirePlatformAdmin><AdvisorPeoRequestsPage /></RequirePlatformAdmin>} />
                <Route path="*" element={<NotFound />} />
              </BackgroundRoutes>
              </FirmAddressGate>
              </AuthRedirectGate>
            </Suspense>
          </ErrorBoundary>
  </>
);

// A data router, so a form with unsaved changes can ask before the app moves to another page (CRM-S4.1, useUnsavedChangesGuard).
// One splat route holds the whole route table below, which is unchanged.
const router = createBrowserRouter([{ path: "*", element: <AppRoutes /> }]);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
        <UserBoundary>
          <FirmAddressProvider>
            <RouterProvider router={router} />
          </FirmAddressProvider>
        </UserBoundary>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
