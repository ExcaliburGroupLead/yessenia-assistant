import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Inbox from "./pages/Inbox";
import Conversation from "./pages/Conversation";
import Clients from "./pages/Clients";
import ClientDetail from "./pages/ClientDetail";
import Calendar from "./pages/Calendar";
import Analytics from "./pages/Analytics";
import Settings from "./pages/Settings";
import LandingPage from "./pages/LandingPage";
import Login from "./pages/Login";
import BookingPage from "./pages/BookingPage";
import IntakePage from "./pages/IntakePage";
import ReviewPage from "./pages/ReviewPage";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import ContactPage from "./pages/ContactPage";
import PortalLogin from "./pages/PortalLogin";
import PortalMagic from "./pages/PortalMagic";
import PortalHome from "./pages/PortalHome";
import Reviews from "./pages/Reviews";
import Referrals from "./pages/Referrals";
import Expenses from "./pages/Expenses";
import Invoices from "./pages/Invoices";
import Marketing from "./pages/Marketing";

function Router() {
  return (
    <Switch>
      {/* Public routes — no auth required */}
      <Route path="/" component={LandingPage} />
      <Route path="/login" component={Login} />
      <Route path="/book" component={BookingPage} />
      <Route path="/intake/:token" component={IntakePage} />
      <Route path="/review/:token" component={ReviewPage} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />
      <Route path="/contact" component={ContactPage} />

      {/* Customer portal — separate auth system (client_session cookie) */}
      <Route path="/portal/login" component={PortalLogin} />
      <Route path="/portal/magic/:token" component={PortalMagic} />
      <Route path="/portal" component={PortalHome} />

      {/* Dashboard routes — auth handled inside DashboardLayout */}
      <Route path="/inbox" component={Inbox} />
      <Route path="/inbox/:clientId" component={Conversation} />
      <Route path="/clients" component={Clients} />
      <Route path="/clients/:id" component={ClientDetail} />
      <Route path="/calendar" component={Calendar} />
      <Route path="/reviews" component={Reviews} />
      <Route path="/referrals" component={Referrals} />
      <Route path="/expenses" component={Expenses} />
      <Route path="/invoices" component={Invoices} />
      <Route path="/marketing" component={Marketing} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/settings" component={Settings} />

      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster richColors position="top-right" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
