import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Inbox from "./pages/Inbox";
import Overview from "./pages/Overview";
import Insights from "./pages/Insights";
import Forms from "./pages/Forms";
import Conversation from "./pages/Conversation";
import Clients from "./pages/Clients";
import ClientDetail from "./pages/ClientDetail";
import Calendar from "./pages/Calendar";
import Analytics from "./pages/Analytics";
import Settings from "./pages/Settings";
import LandingPage from "./pages/LandingPage";
import Login from "./pages/Login";
import Account from "./pages/Account";
import Shop from "./pages/Shop";
import ShopAdmin from "./pages/ShopAdmin";
import WaitlistAdmin from "./pages/WaitlistAdmin";
import BookingPage from "./pages/BookingPage";
import Packages from "./pages/Packages";
import MeetYessie from "./pages/MeetYessie";
import Services from "./pages/Services";
import IntakePage from "./pages/IntakePage";
import ReviewPage from "./pages/ReviewPage";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import ContactPage from "./pages/ContactPage";
import Reviews from "./pages/Reviews";
import PayPage from "./pages/PayPage";
import Blog from "./pages/Blog";
import EducationPage from "./pages/EducationPage";
import BlogPostPage from "./pages/BlogPostPage";
import BlogAdmin from "./pages/BlogAdmin";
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
      <Route path="/shop" component={Shop} />
      <Route path="/packages" component={Packages} />
      <Route path="/services" component={Services} />
      <Route path="/meet" component={MeetYessie} />
      <Route path="/about" component={MeetYessie} />
      <Route path="/intake/:token" component={IntakePage} />
      <Route path="/review/:token" component={ReviewPage} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />
      <Route path="/contact" component={ContactPage} />
      <Route path="/pay" component={PayPage} />
      <Route path="/blog" component={Blog} />
      <Route path="/education" component={EducationPage} />
      <Route path="/blog/:slug" component={BlogPostPage} />

      {/* Customer routes — any signed-in user */}
      <Route path="/account" component={Account} />

      {/* Dashboard routes — auth handled inside DashboardLayout */}
      <Route path="/overview" component={Overview} />
      <Route path="/insights" component={Insights} />
      <Route path="/forms" component={Forms} />
      <Route path="/inbox" component={Inbox} />
      <Route path="/inbox/:clientId" component={Conversation} />
      <Route path="/clients" component={Clients} />
      <Route path="/clients/:id" component={ClientDetail} />
      <Route path="/calendar" component={Calendar} />
      <Route path="/waitlist" component={WaitlistAdmin} />
      <Route path="/reviews" component={Reviews} />
      <Route path="/referrals" component={Referrals} />
      <Route path="/expenses" component={Expenses} />
      <Route path="/invoices" component={Invoices} />
      <Route path="/products" component={ShopAdmin} />
      <Route path="/marketing" component={Marketing} />
      <Route path="/blog-admin" component={BlogAdmin} />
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
